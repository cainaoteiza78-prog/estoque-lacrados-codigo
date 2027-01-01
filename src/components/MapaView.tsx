import { ClipboardCheck, MousePointerClick, Search, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { ShelfMap } from './ShelfMap'
import { PerfumeName } from './status'
import { Badge, Button, Card, Empty, Skeleton, cx } from './ui'
import { useQuery, useRepo } from '../data/repo'
import { nameVolume, plural } from '../lib/format'
import { variantKey } from '../data/contract'

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()

/**
 * Mapa do estoque com o detalhe da posição escolhida.
 * Vive dentro da tela de Estoque (não é mais uma aba própria).
 */
export function MapaView({
  pos,
  onPos,
  perfumeId,
  onClearPerfume,
}: {
  pos: string | null
  onPos: (code: string | null) => void
  perfumeId?: string | null
  onClearPerfume?: () => void
}) {
  const { can } = useRepo()
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const map = useQuery((r) => r.getMap(), [])
  const sections = useQuery((r) => r.listSections(), [])

  const highlight = useMemo(() => {
    const out = new Set<string>()
    const words = norm(q).split(/\s+/).filter(Boolean)
    for (const c of map.data ?? []) {
      for (const b of c.bottles) {
        const byId = perfumeId && variantKey(b.perfume) === perfumeId
        const byQ = words.length > 0 && words.every((w) => norm(`${b.perfume.brand} ${b.perfume.name} ${b.perfume.tester ? 'tester ' : ''}${b.perfume.volumeMl}`).includes(w))
        if (byId || byQ) out.add(c.position.code)
      }
    }
    return out
  }, [map.data, q, perfumeId])

  const current = map.data?.find((c) => c.position.code === pos)
  const groups = useMemo(() => {
    const g = new Map<string, NonNullable<typeof current>['bottles']>()
    current?.bottles.forEach((b) => g.set(variantKey(b.perfume), [...(g.get(variantKey(b.perfume)) ?? []), b]))
    return [...g.values()].sort((a, b) => a[0].perfume.brand.localeCompare(b[0].perfume.brand))
  }, [current])
  const focusName = perfumeId && map.data?.flatMap((c) => c.bottles).find((b) => variantKey(b.perfume) === perfumeId)?.perfume
  const free = current ? current.position.capacity - current.bottles.length : 0

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="flex h-11 min-w-[240px] flex-1 items-center gap-2 rounded-full border border-line bg-white px-4 shadow-soft focus-within:border-brand">
          <Search size={16} className="text-faint" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Acender as posições de um perfume" className="min-w-0 flex-1 bg-transparent text-body outline-none" />
        </label>
        {focusName && (
          <button onClick={onClearPerfume} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-accent-50 px-3 text-micro font-bold text-accent-ink ring-1 ring-accent">
            Acesas: {nameVolume(focusName)} <X size={13} />
          </button>
        )}
        {(q || perfumeId) && <span className="text-caption text-muted">{plural(highlight.size, 'posição acesa', 'posições acesas')}</span>}
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card className="p-4">
          {map.data ? <ShelfMap contents={map.data} selected={pos} highlight={highlight} onSelect={(c) => onPos(c === pos ? null : c)} /> : <Skeleton className="h-[420px]" />}
        </Card>

        <aside>
          {!current ? (
            <Empty icon={<MousePointerClick size={22} />} title="Clique numa posição">
              ou bipe a etiqueta dela para ver o que tem lá.
            </Empty>
          ) : (
            <Card className="p-0">
              <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
                <div>
                  <p className="text-micro font-bold uppercase tracking-[0.12em] text-muted">{current.position.kind === 'nicho' ? 'Nicho' : (sections.data?.find((x) => x.id === current.position.sectionId)?.name ?? 'Seção')}</p>
                  <p className="num text-display text-brand">{current.position.code}</p>
                  {current.position.note && <p className="text-micro text-muted">{current.position.note}</p>}
                </div>
                <div className="text-right">
                  <p className="num text-display">
                    {current.bottles.length}
                    <span className="text-body text-faint">/{current.position.capacity}</span>
                  </p>
                  <p className="text-micro text-muted">frascos</p>
                  {free <= 0 ? <Badge tone="danger">cheia</Badge> : <p className="text-micro text-muted">{plural(free, 'vaga livre', 'vagas livres')}</p>}
                </div>
              </div>
              {groups.length === 0 ? (
                <p className="px-5 py-8 text-center text-caption text-muted">Posição vazia.</p>
              ) : (
                <ul className="max-h-[380px] divide-y divide-line overflow-y-auto">
                  {groups.map((g) => (
                    <li key={variantKey(g[0].perfume)} className={cx('px-5 py-3', perfumeId === variantKey(g[0].perfume) && 'bg-accent-50')}>
                      <div className="flex items-start justify-between gap-3 text-caption">
                        <PerfumeName p={g[0].perfume} />
                        <span className="num text-body font-extrabold text-brand">{g.length}</span>
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {g.map((b) => (
                          <span key={b.code} className="num rounded bg-surface px-1.5 py-0.5 text-micro font-semibold text-muted ring-1 ring-line">
                            {b.code}
                          </span>
                        ))}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {can('inventario') && (
                <div className="border-t border-line p-4">
                  <Button variant="secondary" block onClick={() => navigate(`/inventario?pos=${current.position.code}`)}>
                    <ClipboardCheck size={16} /> Conferir esta posição
                  </Button>
                </div>
              )}
            </Card>
          )}
        </aside>
      </div>
    </div>
  )
}
