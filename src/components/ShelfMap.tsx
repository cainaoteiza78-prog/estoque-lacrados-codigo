import { Layers } from 'lucide-react'
import type { PositionContent } from '../data/contract'
import { useQuery } from '../data/repo'
import { cx } from './ui'

const COLS = 'ABCDEFGHIJ'

/**
 * Desenho do estoque como ele é, de cima para baixo: as seções de cima (em cima da prateleira…),
 * a prateleira em grade (número = linha de cima para baixo, letra = coluna) e as seções de baixo (caixas…).
 */
export function ShelfMap({
  contents,
  selected,
  highlight,
  onSelect,
  compact = false,
}: {
  contents: PositionContent[]
  selected?: string | null
  highlight?: Set<string>
  onSelect?: (code: string) => void
  compact?: boolean
}) {
  const sections = useQuery((r) => r.listSections(), [])
  const niches = contents.filter((c) => c.position.kind === 'nicho')
  const inSection = (sid: string) => contents.filter((c) => c.position.sectionId === sid)
  const rows = Math.max(1, ...niches.map((n) => n.position.row ?? 1))
  const cols = Math.max(1, ...niches.map((n) => n.position.col ?? 1))

  const cell = (c: PositionContent, kind: 'nicho' | 'secao') => {
    const n = c.bottles.length
    const cap = c.position.capacity || 1
    const full = n >= cap
    const sel = selected === c.position.code
    const hl = highlight?.has(c.position.code)
    const brands = [...new Set(c.bottles.map((b) => b.perfume.brand))]
    const level = n === 0 ? 0 : Math.min(3, Math.ceil((n / cap) * 3))
    return (
      <button
        key={c.position.code}
        type="button"
        onClick={() => onSelect?.(c.position.code)}
        aria-pressed={sel}
        aria-label={`Posição ${c.position.code}, ${n} de ${cap} frascos${full ? ', cheia' : ''}`}
        className={cx(
          'group relative flex min-w-0 flex-col rounded-md text-left transition',
          compact ? 'p-2' : 'p-2.5',
          kind === 'nicho' && (compact ? 'min-h-16' : 'min-h-[92px]'),
          kind !== 'nicho' && (compact ? 'min-h-14' : 'min-h-[76px]'),
          sel && 'bg-accent text-brand-3 ring-2 ring-white',
          !sel && level > 0 && 'bg-white text-ink hover:bg-brand-50',
          !sel && level === 2 && 'shadow-[inset_0_-3px_0_var(--color-accent)]',
          !sel && level === 3 && 'shadow-[inset_0_-5px_0_var(--color-accent-2)]',
          !sel && level > 0 && kind !== 'nicho' && 'ring-1 ring-inset ring-line',
          !sel && level === 0 && kind === 'nicho' && 'bg-white/[0.06] text-white/60 ring-1 ring-inset ring-white/15 hover:bg-white/15',
          !sel && level === 0 && kind !== 'nicho' && 'border border-dashed border-line bg-surface text-faint hover:bg-brand-50',
          !sel && full && 'ring-2 ring-inset ring-danger',
          hl && !sel && 'glow ring-2 ring-accent-2',
        )}
      >
        <span className="flex items-baseline justify-between gap-1">
          <span className={cx('num font-extrabold tracking-tight', compact ? 'text-caption' : 'text-body')}>{c.position.code}</span>
          <span className="flex items-baseline gap-0.5">
            <span className={cx('num font-extrabold leading-none', compact ? 'text-body' : 'text-2xl', n === 0 && 'opacity-60')}>{n}</span>
            <span className={cx('num text-micro leading-none', sel ? 'text-brand-3/70' : level === 0 && kind === 'nicho' ? 'text-white/50' : 'text-faint')}>/{cap}</span>
          </span>
        </span>
        {!compact && (
          <span className={cx('mt-auto line-clamp-2 pt-1 text-micro leading-snug', sel ? 'text-brand-3/80' : full ? 'font-bold text-danger' : n === 0 ? '' : 'text-muted')}>
            {full ? 'cheia' : n === 0 ? 'vazio' : brands.slice(0, 2).join(' · ') + (brands.length > 2 ? ` +${brands.length - 2}` : '')}
          </span>
        )}
      </button>
    )
  }

  const section = (sid: string, name: string) => {
    const items = inSection(sid)
    if (!items.length) return null
    return (
      <div key={sid}>
        <p className="mb-1.5 flex items-center gap-1.5 text-micro font-bold uppercase tracking-[0.12em] text-muted">
          <Layers size={13} /> {name}
        </p>
        <div className={cx('grid gap-2', compact ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4')}>{items.map((c) => cell(c, 'secao'))}</div>
      </div>
    )
  }
  const list = sections.data ?? []

  return (
    <div className="grid min-w-0 gap-4">
      {list.filter((x) => x.order < 0).map((x) => section(x.id, x.name))}
      {niches.length > 0 && (
        <div className="shelf-frame rounded-lg p-2.5 pt-1.5 shadow-card sm:p-3 sm:pt-2">
          <div className="grid gap-2" style={{ gridTemplateColumns: `20px repeat(${cols}, minmax(0, 1fr))` }}>
            <span />
            {Array.from({ length: cols }, (_, i) => (
              <span key={i} className="text-center text-micro font-bold text-white/60">
                {COLS[i]}
              </span>
            ))}
            {Array.from({ length: rows }, (_, r) => (
              <Row key={r} r={r + 1} cols={cols} niches={niches} render={(c) => cell(c, 'nicho')} />
            ))}
          </div>
        </div>
      )}
      {list.filter((x) => x.order > 0).map((x) => section(x.id, x.name))}
    </div>
  )
}

function Row({ r, cols, niches, render }: { r: number; cols: number; niches: PositionContent[]; render: (c: PositionContent) => React.ReactNode }) {
  return (
    <>
      <span className="grid place-items-center text-micro font-bold text-white/60">{r}</span>
      {Array.from({ length: cols }, (_, c) => {
        const n = niches.find((x) => x.position.row === r && x.position.col === c + 1)
        return n ? render(n) : <span key={c} className="rounded-md border border-dashed border-white/15" />
      })}
    </>
  )
}
