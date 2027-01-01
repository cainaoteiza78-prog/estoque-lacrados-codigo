// Pessoas e cartões (só quem tem `gerir_usuarios`). Mesmas regras e mensagens do demo.
// POST /api/pessoas  { op: 'listar' | 'salvar' | 'ativar' | 'cartao' | 'cartao-ativo', ... }
import {
  audit,
  currentSession,
  expired,
  handle,
  hashCartao,
  hashSenha,
  isUuid,
  json,
  loadProfiles,
  normalizeCardUid,
  PERMISSIONS,
  RuleError,
  sql,
  str,
  type Profile,
  type Role,
} from './_lib/core.js'

const ROLES: Role[] = ['adm', 'gestor', 'operador']
// auditoria sem a lista de cartões (cada cartão tem o próprio registro)
const sem = (p: Profile): Omit<Profile, 'cards'> => {
  const { cards: _c, ...rest } = p
  return rest
}

export async function POST(req: Request) {
  return handle(req, async (body) => {
    const ctx = await currentSession(req)
    if (!ctx) return expired()
    if (!ctx.profile.permissions.includes('gerir_usuarios')) throw new RuleError('Você não tem permissão para isso.')
    const me = ctx.profile
    const db = sql()
    const op = str(body.op)

    if (op === 'listar') return json({ users: await loadProfiles() })

    if (op === 'salvar') {
      const id = str(body.id) || null
      if (id && !isUuid(id)) throw new RuleError('Pessoa não encontrada.')
      const name = str(body.name).trim()
      const role = str(body.role) as Role
      const perms = Array.isArray(body.permissions) ? [...new Set(body.permissions.map(String))] : []
      const username = str(body.username).trim().toLowerCase() || null
      const password = str(body.password)

      if (name.length < 3) throw new RuleError('Informe o nome completo.')
      if (!ROLES.includes(role)) throw new RuleError('Perfil inválido.')
      if (perms.some((p) => !(PERMISSIONS as readonly string[]).includes(p))) throw new RuleError('Permissão inválida.')
      if (role === 'operador' && username) throw new RuleError('Operador entra só com o cartão (sem usuário e senha).')
      if (username && !/^[a-z0-9._-]{3,40}$/.test(username)) throw new RuleError('Usuário: de 3 a 40 letras sem acento, números, ponto, hífen ou sublinhado.')
      if (username) {
        const dup = (await db`select 1 from pessoas where usuario = ${username} and id is distinct from ${id}::uuid`) as unknown[]
        if (dup.length) throw new RuleError('Esse usuário já existe.')
      }
      const [old] = id ? await loadProfiles([id]) : []
      if (id && !old) throw new RuleError('Pessoa não encontrada.')
      const oldHash = id ? ((await db`select senha_hash from pessoas where id = ${id}`) as { senha_hash: string | null }[])[0]?.senha_hash : null
      if (old?.isOwner && (role !== 'adm' || PERMISSIONS.some((p) => !perms.includes(p)))) throw new RuleError('O ADM principal não perde permissões.')
      if (old?.id === me.id && !perms.includes('gerir_usuarios')) throw new RuleError('Você não pode tirar de si mesmo a gestão de usuários.')
      if (username && !oldHash && !password) throw new RuleError('Defina uma senha para o primeiro acesso.')
      if (password && password.length < 6) throw new RuleError('A senha precisa de pelo menos 6 caracteres.')

      const novoHash = !username ? null : password ? hashSenha(password) : oldHash
      let pid = id
      if (old) {
        await db`update pessoas set nome = ${name}, perfil = ${role}, permissoes = ${perms}, usuario = ${username}, senha_hash = ${novoHash},
                  erros_senha = case when ${!!password} then 0 else erros_senha end,
                  bloqueado_ate = case when ${!!password} then null else bloqueado_ate end
                 where id = ${id}`
      } else {
        const r = (await db`insert into pessoas (nome, perfil, permissoes, usuario, senha_hash) values (${name}, ${role}, ${perms}, ${username}, ${novoHash}) returning id`) as { id: string }[]
        pid = r[0].id
      }
      const [saved] = await loadProfiles([pid!])
      await audit(me.id, old ? 'pessoa_alterada' : 'pessoa_criada', pid, old ? sem(old) : null, { ...sem(saved), senhaTrocada: !!password })
      return json({ user: saved })
    }

    if (op === 'ativar') {
      const id = str(body.id)
      const active = body.active === true
      const [u] = await loadProfiles([id])
      if (!u) throw new RuleError('Pessoa não encontrada.')
      if (!active && (u.isOwner || u.id === me.id)) throw new RuleError('Essa pessoa não pode ser desativada.')
      await db`update pessoas set ativo = ${active} where id = ${id}`
      // desativou: derruba as sessões abertas dela na hora
      if (!active) await db`update sessoes set encerrada_em = now() where pessoa_id = ${id} and encerrada_em is null`
      await audit(me.id, active ? 'pessoa_reativada' : 'pessoa_desativada', id, { active: u.active }, { active })
      return json({ ok: true })
    }

    if (op === 'cartao') {
      const userId = str(body.userId)
      const uid = normalizeCardUid(str(body.uid))
      const label = str(body.label).trim().slice(0, 60) || 'Cartão'
      if (uid.length < 4) throw new RuleError('Aproxime o cartão do leitor para capturar o código.')
      const h = hashCartao(uid)
      const owner = (await db`select p.nome from cartoes c join pessoas p on p.id = c.pessoa_id where c.uid_hash = ${h}`) as { nome: string }[]
      if (owner.length) throw new RuleError(`Este cartão já pertence a ${owner[0].nome}.`)
      const [u] = await loadProfiles([userId])
      if (!u) throw new RuleError('Pessoa não encontrada.')
      const r = (await db`insert into cartoes (pessoa_id, uid_hash, uid_fim, apelido) values (${userId}, ${h}, ${uid.slice(-4)}, ${label})
                          returning id, apelido, ativo, criado_em, uid_fim`) as { id: string; apelido: string; ativo: boolean; criado_em: string; uid_fim: string }[]
      const c = r[0]
      await audit(me.id, 'cartao_criado', c.id, null, { pessoa: userId, apelido: label, fim: c.uid_fim })
      return json({ card: { id: c.id, uid: `…${c.uid_fim}`, label: c.apelido, active: c.ativo, createdAt: new Date(c.criado_em).toISOString() } })
    }

    if (op === 'cartao-ativo') {
      const userId = str(body.userId)
      const cardId = str(body.cardId)
      if (!isUuid(userId) || !isUuid(cardId)) throw new RuleError('Cartão não encontrado.')
      const active = body.active === true
      const r = (await db`update cartoes set ativo = ${active} where id = ${cardId} and pessoa_id = ${userId} returning id`) as unknown[]
      if (!r.length) throw new RuleError('Cartão não encontrado.')
      await audit(me.id, active ? 'cartao_reativado' : 'cartao_desativado', cardId, null, { pessoa: userId })
      return json({ ok: true })
    }

    throw new RuleError('Operação desconhecida.')
  })
}
