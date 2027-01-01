import { randomUUID } from 'node:crypto'
import { handleUpload, type HandleUploadBody } from '@vercel/blob/client'
import { audit, currentSession, expired, handle, json, RuleError, sessionDto, str } from './_lib/core.js'
import { INVOICE_MAX_BYTES } from './_lib/contract.js'
import { query } from './_lib/database.js'
import { cleanupFiles, fileStore } from './_lib/files.js'
import { loadState, lockedSession } from './_lib/stock.js'
import { createRules } from './_lib/rules.js'

export function validatePdfSize(size: number) {
  if (!size) throw new RuleError('O arquivo está vazio.')
  if (!Number.isInteger(size) || size < 0) throw new RuleError('Anexe a nota em PDF.')
  if (size > INVOICE_MAX_BYTES) throw new RuleError(`O PDF passa de ${INVOICE_MAX_BYTES / 1024 / 1024} MB. Diminua o arquivo e tente de novo.`)
}
async function editable(lotId: string, what: string) {
  const [lot] = await query('select data,status from lotes where id=$1',[lotId])
  if (!lot) throw new RuleError('Lote não encontrado.')
  const data = lot.data as { number: number }
  if (lot.status === 'finalizada') throw new RuleError(`A compra ${String(data.number).padStart(4,'0')} está finalizada: não dá para ${what}. Ela só pode ser arquivada.`)
}
async function lotResult(lotId: string, ctx: NonNullable<Awaited<ReturnType<typeof currentSession>>>) {
  return createRules(await loadState(),sessionDto(ctx)).getLot(lotId)
}

export async function POST(req: Request) {
  return handle(req,async (body) => {
    if (body.type === 'blob.upload-completed') {
      // O SDK valida a assinatura do callback; nenhuma mudança depende deste callback.
      return json(await handleUpload({ request:req,body:body as unknown as HandleUploadBody,
        onBeforeGenerateToken:async () => { throw new RuleError('Operação inválida.') },onUploadCompleted:async () => {} }))
    }
    const out = await lockedSession(req,async (ctx) => {
      if (!ctx.profile.permissions.includes('compras')) throw new RuleError('Você não tem permissão para isso.')
      if (body.type === 'blob.generate-client-token') {
        return json(await handleUpload({ request:req,body:body as unknown as HandleUploadBody,
          async onBeforeGenerateToken(pathname) {
            const [upload] = await query(`select lote_id from uploads_nota where caminho=$1 and quem=$2
              and not usado and quando > now() - interval '10 minutes'`,[pathname,ctx.profile.id])
            if (!upload) throw new RuleError('Envio de PDF não autorizado.')
            await editable(String(upload.lote_id),'trocar o PDF da nota')
            return { allowedContentTypes:['application/pdf'],maximumSizeInBytes:INVOICE_MAX_BYTES,
              addRandomSuffix:false,allowOverwrite:false,validUntil:Date.now()+5*60_000 }
          },onUploadCompleted:async () => {},
        }))
      }
      const lotId = str(body.lotId)
      if (body.op === 'preparar') {
        await editable(lotId,'trocar o PDF da nota')
        const size = Number(body.size)
        validatePdfSize(size)
        const path = `notas/${randomUUID()}.pdf`
        const [upload] = await query(`insert into uploads_nota(lote_id,caminho,nome,tamanho,quem)
          values($1,$2,$3,$4,$5) returning id`,[lotId,path,str(body.name) || 'nota.pdf',size,ctx.profile.id])
        return json({ uploadId:upload.id,pathname:path })
      }
      if (body.op === 'concluir') {
        await editable(lotId,'trocar o PDF da nota')
        const [upload] = await query(`select * from uploads_nota where id::text=$1 and lote_id=$2 and quem=$3
          and not usado and quando > now() - interval '10 minutes' for update`,[str(body.uploadId),lotId,ctx.profile.id])
        if (!upload) throw new RuleError('Envio de PDF não autorizado.')
        const file = await fileStore().read(String(upload.caminho))
        if (!file) throw new RuleError('O PDF ainda não foi recebido. Tente de novo.')
        validatePdfSize(file.size)
        // Confere o conteúdo no servidor e limita também os bytes efetivamente recebidos.
        const reader = file.stream.getReader()
        let size = 0
        const head: number[] = []
        try {
          while (true) {
            const chunk = await reader.read()
            if (chunk.done) break
            size += chunk.value.byteLength
            validatePdfSize(size)
            for (const byte of chunk.value) { if (head.length === 5) break; head.push(byte) }
          }
        } finally { await reader.cancel().catch(() => {}) }
        validatePdfSize(size)
        if (String.fromCharCode(...head) !== '%PDF-') throw new RuleError('Anexe a nota em PDF.')
        if (size !== Number(upload.tamanho)) throw new RuleError('O tamanho do PDF recebido não confere. Tente de novo.')
        await query(`insert into arquivos_a_excluir(caminho,quem) select caminho,$2 from notas where lote_id=$1
          on conflict do nothing`,[lotId,ctx.profile.id])
        await query(`insert into notas(lote_id,caminho,nome,tamanho,quem) values($1,$2,$3,$4,$5)
          on conflict(lote_id) do update set caminho=excluded.caminho,nome=excluded.nome,tamanho=excluded.tamanho,
          quem=excluded.quem,quando=clock_timestamp()`,[lotId,upload.caminho,upload.nome,size,ctx.profile.id])
        await query('update uploads_nota set usado=true where id=$1',[upload.id])
        await audit(ctx.profile.id,'nota_anexada',lotId,null,{ name:upload.nome,size })
        return json({ result:await lotResult(lotId,ctx) })
      }
      if (body.op === 'baixar') {
        const [note] = await query('select caminho from notas where lote_id=$1',[lotId])
        if (!note) return new Response(null,{ status:204,headers:{ 'cache-control':'no-store' } })
        const file = await fileStore().read(String(note.caminho))
        if (!file) throw new RuleError('O PDF ainda não foi recebido. Tente de novo.')
        return new Response(file.stream,{ headers:{ 'content-type':'application/pdf','cache-control':'no-store',
          'x-content-type-options':'nosniff','content-disposition':'attachment; filename="nota.pdf"' } })
      }
      if (body.op === 'remover') {
        await editable(lotId,'tirar o PDF da nota')
        await query(`insert into arquivos_a_excluir(caminho,quem) select caminho,$2 from notas where lote_id=$1
          on conflict do nothing`,[lotId,ctx.profile.id])
        await query('delete from notas where lote_id=$1',[lotId])
        await audit(ctx.profile.id,'nota_removida',lotId,null,null)
        return json({ result:await lotResult(lotId,ctx) })
      }
      throw new RuleError('Operação desconhecida.')
    })
    if (out instanceof Response && out.status < 400) await cleanupFiles()
    return out instanceof Response ? out : expired()
  })
}
