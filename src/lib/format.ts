// Datas sempre em horário de Brasília.
const TZ = 'America/Sao_Paulo'

export const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2 })
export const int = (n: number) => n.toLocaleString('pt-BR')

const toDate = (v: string) => new Date(v.length === 10 ? `${v}T12:00:00-03:00` : v)

export const fmtDate = (v: string, opts: Intl.DateTimeFormatOptions = { day: '2-digit', month: '2-digit', year: 'numeric' }) =>
  toDate(v).toLocaleDateString('pt-BR', { timeZone: TZ, ...opts }).replace(/\./g, '')
export const fmtShort = (v: string) => fmtDate(v, { day: '2-digit', month: 'short' })
export const fmtTime = (v: string) => toDate(v).toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' })
export const fmtDateTime = (v: string) => `${fmtDate(v, { day: '2-digit', month: '2-digit' })} ${fmtTime(v)}`

/** hoje em Brasília, AAAA-MM-DD */
export const today = () => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10)
export const daysAgo = (n: number) => new Date(Date.now() - 3 * 3_600_000 - n * 86_400_000).toISOString().slice(0, 10)

/** "há 3 dias", "hoje", "ontem" */
export const ago = (iso: string) => {
  const d = Math.floor((Date.now() - Date.parse(iso)) / 86_400_000)
  if (d <= 0) return `hoje, ${fmtTime(iso)}`
  if (d === 1) return `ontem, ${fmtTime(iso)}`
  return `há ${d} dias`
}

export const plural = (n: number, one: string, many: string) => `${int(n)} ${n === 1 ? one : many}`

/** nome do frasco com a marca de tester: "Sauvage EDP (tester)" */
export const bottleName = (p: { name: string; tester?: boolean }) => `${p.name}${p.tester ? ' (tester)' : ''}`
/** "Sauvage EDP (tester) 100 ml" */
export const nameVolume = (p: { name: string; volumeMl: number; tester?: boolean }) => `${bottleName(p)} ${p.volumeMl} ml`
export const perfumeLabel = (p: { brand: string; name: string; volumeMl: number; tester?: boolean }) => `${p.brand} ${nameVolume(p)}`

/**
 * Lê valor digitado em reais: "89,90", "1.234,56", "89.90", "R$ 10".
 * O último separador (ponto ou vírgula) seguido de 1–2 dígitos é o decimal.
 * Vazio → null · inválido → NaN.
 */
export function parseMoney(input: string): number | null {
  const s = input.replace(/[R$\s]/g, '')
  if (!s) return null
  const m = s.match(/^(.*?)[.,](\d{1,2})$/)
  const int = (m ? m[1] : s).replace(/[.,]/g, '')
  if (!/^\d+$/.test(int || '0') || (m && !/^\d*$/.test(m[1].replace(/[.,]/g, '')))) return NaN
  return Number(`${int || '0'}.${m ? m[2] : '0'}`)
}
