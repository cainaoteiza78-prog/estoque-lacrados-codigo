import { ArrowRight, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { ScanFeedback, ScanInput, feedback, type FeedbackMsg } from '../components/scan'
import { ShelfMap } from '../components/ShelfMap'
import { PerfumeName, PosChip, StatusBadge } from '../components/status'
import { Button, Card, IconButton, PageHeader, SectionTitle } from '../components/ui'
import type { Bottle } from '../data/contract'
import { useQuery, useRepo } from '../data/repo'
import { classify, supplyCode } from '../lib/codes'
import { nameVolume, plural } from '../lib/format'
import { freeAt } from '../lib/lugar'
import { useOnScan } from '../lib/scanner'
import { useScanQueue } from '../lib/scan-queue'
import { beep } from '../lib/sound'

export function Guardar() {
  const { repo, refresh } = useRepo()
  const [params] = useSearchParams()
  const mover = params.get('modo') === 'mover'
  const [list, setList] = useState<Bottle[]>([])
  const [dest, setDest] = useState<string | null>(null)
  const [msg, setMsg] = useState<FeedbackMsg | null>(null)
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState<string[]>([])
  const map = useQuery((r) => r.getMap(), [])
  const codes = map.data?.map((c) => c.position.code) ?? []
  /** vagas livres numa posição (null = mapa ainda carregando) */
  const vagas = (code: string) => {
    const c = map.data?.find((x) => x.position.code === code)
    return c ? freeAt(c) : null
  }

  // códigos já na lista ou sendo consultados (leitura dupla do leitor não entra duas vezes)
  const seen = useRef(new Set<string>())
  useEffect(() => {
    seen.current = new Set(list.map((b) => b.code))
  }, [list])

  const addBottle = async (code: string) => {
    if (seen.current.has(code)) {
      beep.error()
      return setMsg(feedback('info', `${code} já está na lista`))
    }
    seen.current.add(code)
    let d
    try {
      d = await repo.getBottle(code)
    } catch (e) {
      seen.current.delete(code)
      setPending((old) => old.includes(code) ? old : [...old,code])
      beep.error()
      return setMsg(feedback('error', 'Não deu para ler o frasco', e instanceof Error ? e.message : String(e)))
    }
    setPending((old) => old.filter((c) => c !== code))
    if (!d || d.bottle.status === 'retirado' || d.bottle.status === 'extraviado') seen.current.delete(code)
    if (!d) {
      beep.error()
      return setMsg(feedback('error', `Código ${code} não encontrado`, 'Confira se a etiqueta é deste sistema.'))
    }
    if (d.lotStatus === 'rascunho') {
      beep.error()
      seen.current.delete(code)
      return setMsg(feedback('error', `As etiquetas do lote ${d.bottle.lotCode} ainda não foram impressas`, 'Imprima as etiquetas em Compras antes de mexer nos frascos deste lote.'))
    }
    const b = d.bottle
    if (b.status === 'retirado') {
      beep.error()
      return setMsg(feedback('error', `${code} consta como retirado`, 'Para voltar ao estoque, o gestor precisa registrar a devolução com o motivo.'))
    }
    if (b.status === 'extraviado') {
      beep.error()
      return setMsg(feedback('error', `${code} está marcado como extraviado`, 'Use o inventário da posição para corrigir.'))
    }
    beep.ok()
    setList((l) => (l.some((x) => x.code === b.code) ? l : [b, ...l]))
    setMsg(feedback('ok', nameVolume(b.perfume), b.positionCode ? `Hoje em ${b.positionCode}. Bipe a posição de destino.` : 'Frasco novo. Bipe a posição onde ele vai ficar.'))
  }

  const commit = async (pos: string) => {
    if (busy) return
    if (pending.length) return setMsg(feedback('error', 'Há leituras pendentes', pending.join(', ')))
    const livre = vagas(pos)
    if (!list.length) {
      setDest(pos)
      if (livre === 0) {
        beep.error()
        return setMsg(feedback('error', `${pos} está cheia`, 'Escolha outra posição ou tire frascos de lá antes.'))
      }
      beep.ok()
      return setMsg(feedback('info', `Destino: ${pos}`, `Cabe${livre === 1 ? '' : 'm'} mais ${livre} ${livre === 1 ? 'frasco' : 'frascos'} aí. Agora bipe os frascos.`))
    }
    // quem já está lá não ocupa vaga nova
    const chegando = list.filter((b) => b.positionCode !== pos).length
    if (livre != null && chegando > livre) {
      beep.error()
      return setMsg(
        feedback(
          'error',
          livre === 0 ? `${pos} está cheia` : `Em ${pos} cabe${livre === 1 ? '' : 'm'} só mais ${livre}`,
          livre === 0
            ? `Você tem ${plural(chegando, 'frasco', 'frascos')} na mão. Escolha outra posição.`
            : `Você tem ${plural(chegando, 'frasco', 'frascos')} na mão. Leve o resto para outra posição.`,
        ),
      )
    }
    setBusy(true)
    const submitted = new Set(list.map((b) => b.code))
    try {
      const done = await repo.storeBottles(
        list.map((b) => b.code),
        pos,
      )
      beep.done()
      // compra que acabou de ter todos os frascos guardados: avisa que já pode ser finalizada
      const lots = await Promise.all([...new Set(list.map((b) => b.lotId))].map((id) => repo.getLot(id).catch(() => null)))
      const prontos = lots.filter((l) => l && l.status === 'pendente' && l.waitingCount === 0).map((l) => l!.code)
      const extra = prontos.length ? ` ${prontos.length === 1 ? `O lote ${prontos[0]} está` : `Os lotes ${prontos.join(', ')} estão`} todo guardado: já dá para finalizar a compra.` : ''
      setMsg(feedback('ok', `${plural(list.length, 'frasco guardado', 'frascos guardados')} em ${pos}`, (done.length < list.length ? `${list.length - done.length} já estavam lá.` : 'Registrado com o seu nome e o horário.') + extra))
      setList((current) => current.filter((b) => !submitted.has(b.code)))
      setDest(null)
      refresh()
    } catch (e) {
      beep.error()
      setMsg(feedback('error', 'Não deu para guardar', e instanceof Error ? e.message : String(e)))
    } finally {
      setBusy(false)
    }
  }

  const enqueue = useScanQueue(async (raw) => {
    const s = classify(raw, codes)
    if (s.kind === 'frasco') await addBottle(s.code)
    else if (s.kind === 'posicao') {
      if (!codes.includes(s.code)) {
        beep.error()
        return setMsg(feedback('error', `Posição ${s.code} não cadastrada`))
      }
      await commit(s.code)
    } else {
      beep.error()
      setMsg(supplyCode(raw) ? feedback('error', 'Isso é um pacote de insumo', 'Insumos entram pela tela Insumos.') : feedback('error', `Não reconheci "${s.raw}"`, 'Bipe a etiqueta de um frasco ou de uma posição.'))
    }
  })
  useOnScan(enqueue)

  // vindo da ficha do frasco ou da devolução (?c=frasco&pos=destino sugerido)
  const pre = params.get('c')
  const preDest = params.get('pos')
  useEffect(() => {
    if (pre) addBottle(pre)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pre])
  useEffect(() => {
    if (preDest) setDest(preDest)
  }, [preDest])

  return (
    <div className="rise">
      <PageHeader
        title={mover ? 'Mover frascos' : 'Guardar frascos'}
      />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="space-y-4">
          <Steps n={list.length} dest={dest} />
          <ScanInput placeholder={list.length ? 'Bipe mais frascos ou a posição' : 'Bipe o frasco'} />
          <ScanFeedback msg={msg} />
          {pending.length > 0 && <Card className="space-y-2 p-3"><p className="num text-caption text-danger">{pending.join(', ')}</p><Button variant="secondary" onClick={() => { for (const code of pending) enqueue(code) }}>Tentar leituras de novo</Button></Card>}

          <Card className="p-0">
            <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
              <p className="text-section">
                Na mão <span className="num text-muted">· {list.length}</span>
              </p>
              {list.length > 0 && (
                <Button size="sm" variant="ghost" onClick={() => setList([])}>
                  Limpar
                </Button>
              )}
            </div>
            {list.length === 0 ? (
              <p className="px-5 py-8 text-center text-caption text-muted">Nenhum frasco bipado ainda.</p>
            ) : (
              <ul className="max-h-[360px] divide-y divide-line overflow-y-auto">
                {list.map((b) => (
                  <li key={b.code} className="flash flex items-center gap-4 px-5 py-2.5">
                    <span className="num w-[72px] shrink-0 font-bold text-brand">{b.code}</span>
                    <span className="min-w-0 flex-1 text-caption">
                      <PerfumeName p={b.perfume} />
                    </span>
                    <span className="flex items-center gap-2">
                      {b.positionCode ? <PosChip code={b.positionCode} /> : <StatusBadge status={b.status} />}
                      <ArrowRight size={16} className="text-faint" />
                      {dest ? <PosChip code={dest} active /> : <span className="num w-10 text-center text-caption font-bold text-faint">?</span>}
                    </span>
                    <IconButton label={`Tirar ${b.code} da lista`} onClick={() => setList((l) => l.filter((x) => x.code !== b.code))}>
                      <Trash2 size={16} />
                    </IconButton>
                  </li>
                ))}
              </ul>
            )}
            {list.length > 0 && dest && (
              <div className="space-y-2 border-t border-line p-4">
                <Button block size="lg" disabled={busy} onClick={() => commit(dest)}>
                  Confirmar: {plural(list.length, 'frasco', 'frascos')} em {dest}
                </Button>
                {vagas(dest) != null && (
                  <p className="text-center text-micro text-muted">
                    {vagas(dest) === 0 ? `${dest} está cheia.` : `${dest}: ${plural(vagas(dest)!, 'vaga livre', 'vagas livres')}.`}
                  </p>
                )}
              </div>
            )}
          </Card>
        </div>

        <aside>
          <SectionTitle>Posições</SectionTitle>
          <Card className="p-3">
            {map.data && <ShelfMap compact contents={map.data} selected={dest} onSelect={(c) => (list.length ? commit(c) : setDest(c))} />}
          </Card>
        </aside>
      </div>
    </div>
  )
}

function Steps({ n, dest }: { n: number; dest: string | null }) {
  const step = n === 0 ? 1 : 2
  const items = ['Bipe os frascos', 'Bipe a posição']
  return (
    <ol className="flex gap-2">
      {items.map((t, i) => (
        <li
          key={t}
          className={`flex h-10 flex-1 items-center gap-2 rounded-full px-4 text-caption font-semibold ${i + 1 === step ? 'bg-brand text-white' : i + 1 < step ? 'bg-brand-50 text-brand' : 'bg-white text-muted ring-1 ring-line'}`}
        >
          <span className={`num grid size-6 place-items-center rounded-full text-micro font-bold ${i + 1 === step ? 'bg-white/20' : 'bg-white'}`}>{i + 1}</span>
          {t}
          {i === 0 && n > 0 && <span className="num ml-auto text-micro">{n}</span>}
          {i === 1 && dest && <span className="num ml-auto text-micro">{dest}</span>}
        </li>
      ))}
    </ol>
  )
}
