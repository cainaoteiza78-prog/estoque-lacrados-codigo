// Núcleo do servidor: banco (Neon), senhas, cartões, sessão e respostas.
// Arquivos em api/_lib não viram rota na Vercel (o "_" esconde).
import { sql } from './database.js'
export { sql } from './database.js'
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { RuleError } from './contract.js'

// ---------------------------------------------------------------- regras do contrato
// Cópia de src/data/contract.ts (as funções da Vercel não importam de src/).
export type Role = 'adm' | 'gestor' | 'operador'
export const PERMISSIONS = ['buscar', 'guardar', 'retirar', 'devolver', 'compras', 'inventario', 'cadastros', 'historico', 'ver_custo', 'gerir_usuarios'] as const
export type Permission = (typeof PERMISSIONS)[number]
export const normalizeCardUid = (raw: string) => raw.toUpperCase().replace(/[^0-9A-Z]/g, '')
export const IDLE_MINUTES = 5
export const MAX_SENHA_ERROS = 5
export const BLOQUEIO_MINUTOS = 15

export { RuleError } from './contract.js'
export class SessionExpired extends Error {}

// ---------------------------------------------------------------- banco
function env(name: string) {
  const v = process.env[name]
  if (!v) throw new Error(`Variável ${name} não configurada no servidor.`)
  return v
}

// ---------------------------------------------------------------- senha (scrypt) e cartão (HMAC)
export function hashSenha(senha: string) {
  const salt = randomBytes(16)
  const h = scryptSync(senha, salt, 32)
  return `scrypt$${salt.toString('base64')}$${h.toString('base64')}`
}
export function confereSenha(senha: string, guardado: string | null) {
  if (!guardado) return false
  const parts = guardado.split('$')
  if (parts.length !== 3) return false
  const [alg, s, h] = parts
  if (alg !== 'scrypt' || !s || !h) return false
  const salt = Buffer.from(s, 'base64')
  const esperado = Buffer.from(h, 'base64')
  if (salt.length !== 16 || esperado.length !== 32 || salt.toString('base64') !== s || esperado.toString('base64') !== h) return false
  const calc = scryptSync(senha, salt, 32)
  return timingSafeEqual(calc, esperado)
}
/** Só o hash do UID normalizado vai para o banco (com pepper fora do banco). */
export const hashCartao = (uidNormalizado: string) => createHmac('sha256', env('CARD_PEPPER')).update(uidNormalizado).digest('hex')
export const hashToken = (t: string) => createHmac('sha256', env('CARD_PEPPER')).update(`sessao:${t}`).digest('hex')

// ---------------------------------------------------------------- pessoas
export interface PessoaRow {
  id: string
  nome: string
  perfil: Role
  permissoes: string[]
  ativo: boolean
  usuario: string | null
  dono: boolean
  criado_em: string
}
interface CartaoRow {
  id: string
  pessoa_id: string
  uid_fim: string
  apelido: string
  ativo: boolean
  criado_em: string
}

const iso = (d: unknown) => new Date(d as string).toISOString()

/** Formato `Profile` do contrato. O UID do cartão não existe no banco: mostra só o final. */
export function toProfile(p: PessoaRow, cartoes: CartaoRow[]) {
  return {
    id: p.id,
    name: p.nome,
    role: p.perfil,
    permissions: p.permissoes.filter((x): x is Permission => (PERMISSIONS as readonly string[]).includes(x)),
    active: p.ativo,
    username: p.usuario,
    isOwner: p.dono,
    createdAt: iso(p.criado_em),
    cards: cartoes
      .filter((c) => c.pessoa_id === p.id)
      .map((c) => ({ id: c.id, uid: `…${c.uid_fim}`, label: c.apelido, active: c.ativo, createdAt: iso(c.criado_em) })),
  }
}

export const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)

export async function loadProfiles(ids?: string[]) {
  const db = sql()
  if (ids) ids = ids.filter(isUuid)
  const pessoas = await db`select p.id, p.nome, p.perfil, p.permissoes, p.ativo, p.usuario, p.dono, p.criado_em,
    coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'pessoa_id',c.pessoa_id,'uid_fim',c.uid_fim,
      'apelido',c.apelido,'ativo',c.ativo,'criado_em',c.criado_em) order by c.criado_em)
      from cartoes c where c.pessoa_id=p.id),'[]'::jsonb) as cartoes
    from pessoas p where (${ids === undefined}::boolean or p.id=any(${ids ?? []}::uuid[]))
    order by p.criado_em` as unknown as (PessoaRow & { cartoes: CartaoRow[] })[]
  return pessoas.map((p) => toProfile(p, p.cartoes))
}
export type Profile = ReturnType<typeof toProfile>

export async function audit(quem: string | null, acao: string, alvo: string | null, antes: unknown, depois: unknown) {
  await sql()`insert into auditoria (quem, acao, alvo, antes, depois) values (${quem}, ${acao}, ${alvo}, ${antes == null ? null : JSON.stringify(antes)}::jsonb, ${depois == null ? null : JSON.stringify(depois)}::jsonb)`
}

// ---------------------------------------------------------------- sessão (cookie httpOnly)
const COOKIE = 'lacrados_sessao'

function readCookie(req: Request) {
  const raw = req.headers.get('cookie') ?? ''
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=')
    if (k === COOKIE) return decodeURIComponent(v.join('='))
  }
  return null
}

export function cookieHeader(token: string | null) {
  // sessão do navegador; quem manda no prazo é o servidor (5 min sem uso)
  if (!token) return `${COOKIE}=; Path=/api; HttpOnly; Secure; SameSite=Strict; Max-Age=0`
  return `${COOKIE}=${encodeURIComponent(token)}; Path=/api; HttpOnly; Secure; SameSite=Strict; Max-Age=43200`
}

export async function createSession(pessoaId: string, metodo: 'cartao' | 'senha') {
  const token = randomBytes(32).toString('base64url')
  await sql()`insert into sessoes (token_hash, pessoa_id, metodo) values (${hashToken(token)}, ${pessoaId}, ${metodo})`
  return token
}

export interface Ctx {
  token: string
  profile: Profile
  method: 'cartao' | 'senha'
}

/**
 * Sessão válida = não encerrada, usada há menos de 5 min e pessoa ativa.
 * `renew` grava o uso agora (identificar cartão não renova, pelo contrato).
 */
export async function currentSession(req: Request, renew = true): Promise<Ctx | null> {
  const token = readCookie(req)
  if (!token) return null
  const h = hashToken(token)
  const db = sql()
  const rows = (await db`
    select s.pessoa_id, s.metodo
      from sessoes s join pessoas p on p.id = s.pessoa_id
     where s.token_hash = ${h} and s.encerrada_em is null and p.ativo
       and s.ultimo_uso > clock_timestamp() - make_interval(mins => ${IDLE_MINUTES})`) as { pessoa_id: string; metodo: 'cartao' | 'senha' }[]
  if (!rows.length) return null
  if (renew) await db`update sessoes set ultimo_uso = clock_timestamp() where token_hash = ${h}`
  const [profile] = await loadProfiles([rows[0].pessoa_id])
  return { token, profile, method: rows[0].metodo }
}

export async function endSession(token: string) {
  await sql()`update sessoes set encerrada_em = now() where token_hash = ${hashToken(token)} and encerrada_em is null`
}

export const sessionDto = (c: Ctx) => ({ profile: c.profile, method: c.method, idleMinutes: IDLE_MINUTES })

// ---------------------------------------------------------------- respostas
export function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } })
}

/** Lê o corpo, roda a operação e converte erro de regra em 400 com a mensagem pronta. */
export async function handle(req: Request, run: (body: Record<string, unknown>) => Promise<Response>) {
  if (req.method !== 'POST') return json({ error: 'Método não permitido.' }, 405)
  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
    return await run(body ?? {})
  } catch (e) {
    if (e instanceof SessionExpired) return expired()
    if (e instanceof RuleError) return json({ error: e.message }, 400)
    console.error(e)
    return json({ error: 'Erro no servidor. Tente de novo em instantes.' }, 500)
  }
}

export const expired = () => json({ error: 'Sessão encerrada. Aproxime o cartão de novo.', expired: true }, 401)

export const str = (v: unknown) => (typeof v === 'string' ? v : '')
