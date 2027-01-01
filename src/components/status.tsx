import type { BottleStatus, MovementKind, Role } from '../data/contract'
import { Badge, cx, type Tone } from './ui'

export const STATUS: Record<BottleStatus, { label: string; tone: Tone }> = {
  aguardando_guarda: { label: 'Aguardando guarda', tone: 'accent' },
  em_estoque: { label: 'Em estoque', tone: 'success' },
  retirado: { label: 'Retirado', tone: 'neutral' },
  extraviado: { label: 'Extraviado', tone: 'danger' },
}

export const StatusBadge = ({ status }: { status: BottleStatus }) => <Badge tone={STATUS[status].tone}>{STATUS[status].label}</Badge>

export const KIND: Record<MovementKind, { label: string; tone: Tone }> = {
  entrada: { label: 'Entrada', tone: 'brand' },
  guarda: { label: 'Guarda', tone: 'success' },
  movimentacao: { label: 'Mudou de lugar', tone: 'brand' },
  retirada: { label: 'Retirada', tone: 'warning' },
  devolucao: { label: 'Devolução', tone: 'accent' },
  ajuste: { label: 'Ajuste', tone: 'danger' },
}

export const KindBadge = ({ kind }: { kind: MovementKind }) => <Badge tone={KIND[kind].tone}>{KIND[kind].label}</Badge>

export const ROLE_LABEL: Record<Role, string> = { adm: 'ADM geral', gestor: 'Gestor de estoque', operador: 'Operador' }

/** Chip de posição: "1A · 2" */
export function PosChip({ code, count, onClick, active }: { code: string; count?: number; onClick?: () => void; active?: boolean }) {
  const cls = cx(
    'num inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-caption font-bold ring-1 ring-inset transition',
    active ? 'bg-brand text-white ring-brand' : 'bg-brand-50 text-brand ring-brand-100',
    onClick && !active && 'hover:bg-brand-100',
  )
  const body = (
    <>
      {code}
      {count != null && <span className={active ? 'text-white/75' : 'text-muted'}>· {count}</span>}
    </>
  )
  return onClick ? (
    <button type="button" onClick={onClick} className={cls} title={`Ver ${code} no mapa`}>
      {body}
    </button>
  ) : (
    <span className={cls}>{body}</span>
  )
}

/** "(tester)" em fonte menor, logo depois do nome do perfume · nada se não for tester */
export function TesterTag({ p, className = 'text-muted' }: { p: { tester?: boolean }; className?: string }) {
  if (!p.tester) return null
  return <span className={`ml-1 text-[0.82em] font-semibold ${className}`}>(tester)</span>
}

export function PerfumeName({ p, sub = true }: { p: { brand: string; name: string; volumeMl: number; tester?: boolean }; sub?: boolean }) {
  return (
    <span className="block min-w-0">
      <span className="block truncate font-semibold text-ink">
        {p.name}
        <TesterTag p={p} />
      </span>
      {sub && (
        <span className="block truncate text-micro text-muted">
          {p.brand} · <span className="num">{p.volumeMl} ml</span>
        </span>
      )}
    </span>
  )
}
