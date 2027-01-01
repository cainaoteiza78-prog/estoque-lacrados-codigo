// Login por cartão e por senha, sessão, sair e "de quem é este cartão?".
// POST /api/auth  { op: 'sessao' | 'cartao' | 'senha' | 'sair' | 'identificar', ... }
import {
  audit,
  BLOQUEIO_MINUTOS,
  confereSenha,
  cookieHeader,
  createSession,
  currentSession,
  endSession,
  expired,
  handle,
  hashCartao,
  json,
  MAX_SENHA_ERROS,
  normalizeCardUid,
  RuleError,
  sessionDto,
  sql,
  str,
} from './_lib/core.js'

export async function POST(req: Request) {
  return handle(req, async (body) => {
    const op = str(body.op)
    const db = sql()

    if (op === 'sessao') {
      const ctx = await currentSession(req)
      return json({ session: ctx ? sessionDto(ctx) : null })
    }

    if (op === 'sair') {
      const ctx = await currentSession(req, false)
      if (ctx) await endSession(ctx.token)
      return json({ ok: true }, 200, { 'set-cookie': cookieHeader(null) })
    }

    if (op === 'cartao') {
      const uid = normalizeCardUid(str(body.uid))
      if (uid.length < 4) throw new RuleError('Cartão não cadastrado.')
      const rows = (await db`
        select c.id as cartao_id, c.ativo as cartao_ativo, p.id, p.ativo
          from cartoes c join pessoas p on p.id = c.pessoa_id
         where c.uid_hash = ${hashCartao(uid)}`) as { cartao_id: string; cartao_ativo: boolean; id: string; ativo: boolean }[]
      const r = rows[0]
      if (!r) {
        await audit(null, 'login_cartao_recusado', null, null, { motivo: 'nao_cadastrado', fim: uid.slice(-4) })
        throw new RuleError('Cartão não cadastrado.')
      }
      if (!r.cartao_ativo) {
        await audit(r.id, 'login_cartao_recusado', r.cartao_id, null, { motivo: 'cartao_desativado' })
        throw new RuleError('Este cartão foi desativado. Fale com o ADM.')
      }
      if (!r.ativo) {
        await audit(r.id, 'login_cartao_recusado', r.cartao_id, null, { motivo: 'pessoa_desativada' })
        throw new RuleError('Acesso desativado. Fale com o ADM.')
      }
      return entrar(r.id, 'cartao')
    }

    if (op === 'senha') {
      const usuario = str(body.username).trim().toLowerCase()
      const senha = str(body.password)
      const rows = (await db`
        select id, perfil, ativo, senha_hash, erros_senha, bloqueado_ate > now() as bloqueado
          from pessoas where usuario = ${usuario}`) as { id: string; perfil: string; ativo: boolean; senha_hash: string | null; erros_senha: number; bloqueado: boolean | null }[]
      const p = rows[0]
      if (!p) throw new RuleError('Usuário ou senha incorretos.')
      if (p.bloqueado) throw new RuleError(`Muitas tentativas erradas. Tente de novo em ${BLOQUEIO_MINUTOS} minutos ou entre com o cartão.`)
      if (!confereSenha(senha, p.senha_hash)) {
        const erros = p.erros_senha + 1
        if (erros >= MAX_SENHA_ERROS) {
          await db`update pessoas set erros_senha = 0, bloqueado_ate = now() + make_interval(mins => ${BLOQUEIO_MINUTOS}) where id = ${p.id}`
          await audit(p.id, 'senha_bloqueada', p.id, null, { erros })
          throw new RuleError(`Muitas tentativas erradas. Tente de novo em ${BLOQUEIO_MINUTOS} minutos ou entre com o cartão.`)
        }
        await db`update pessoas set erros_senha = ${erros} where id = ${p.id}`
        throw new RuleError('Usuário ou senha incorretos.')
      }
      if (!p.ativo) throw new RuleError('Acesso desativado.')
      if (p.perfil === 'operador') throw new RuleError('Operador entra só com o cartão.')
      await db`update pessoas set erros_senha = 0, bloqueado_ate = null where id = ${p.id}`
      return entrar(p.id, 'senha')
    }

    if (op === 'identificar') {
      const ctx = await currentSession(req, false)
      if (!ctx) return expired()
      const uid = normalizeCardUid(str(body.uid))
      if (uid.length < 4) return json({ who: null })
      const rows = (await db`select pessoa_id from cartoes where uid_hash = ${hashCartao(uid)}`) as { pessoa_id: string }[]
      if (!rows.length) return json({ who: null })
      return json({ who: rows[0].pessoa_id === ctx.profile.id ? 'proprio' : 'outro' })
    }

    throw new RuleError('Operação desconhecida.')
  })

  async function entrar(pessoaId: string, metodo: 'cartao' | 'senha') {
    const token = await createSession(pessoaId, metodo)
    await audit(pessoaId, metodo === 'cartao' ? 'login_cartao' : 'login_senha', pessoaId, null, null)
    const ctx = await currentSession(new Request(req.url, { headers: { cookie: `lacrados_sessao=${encodeURIComponent(token)}` } }))
    return json({ session: sessionDto(ctx!) }, 200, { 'set-cookie': cookieHeader(token) })
  }
}
