import { ChevronDown, Download, LayoutGrid, Search, SlidersHorizontal, X } from 'lucide-react'
import { Fragment, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { MapaView } from '../components/MapaView'
import { PrintOne } from '../components/PrintOne'
import { PerfumeName, PosChip, StatusBadge } from '../components/status'
import { Badge, Button, Card, Empty, PageHeader, Select, Sheet, Skeleton, Stat, cx } from '../components/ui'
import { variantKey, type Bottle } from '../data/contract'
import { useQuery, useRepo } from '../data/repo'
import { exportXlsx } from '../lib/export'
import { ago, bottleName, brl, fmtDate, int, today } from '../lib/format'

export function Estoque() {
  const { can } = useRepo()
  const cost = can('ver_custo')
  const [params, setParams] = useSearchParams()
  const focus = params.get('perfume')
  // ?pos=1A abre o mapa por cima da lista (a leitura da etiqueta de posição cai aqui)
  const mapPos = params.get('pos')
  const mapPerfume = params.get('mapaPerfume')
  const [mapOpen, setMapOpen] = useState(!!mapPos)
  const setQuery = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (v == null) next.delete(k)
      else next.set(k, v)
    }
    setParams(next, { replace: true })
  }
  const openMap = (code: string | null, perfumeId?: string | null) => {
    setQuery({ pos: code, mapaPerfume: perfumeId ?? null })
    setMapOpen(true)
  }
  const closeMap = () => {
    setMapOpen(false)
    setQuery({ pos: null, mapaPerfume: null })
  }
  // bipar a etiqueta de uma posição já estando aqui: abre o mapa nela
  useEffect(() => {
    if (mapPos) setMapOpen(true)
  }, [mapPos])
  const [q, setQ] = useState('')
  const [brand, setBrand] = useState('')
  const [pos, setPos] = useState('')
  const [sort, setSort] = useState<'nome' | 'saldo' | 'valor' | 'parado'>('nome')
  // filtros ficam escondidos atrás de um botão: a busca basta no dia a dia
  const [showFilters, setShowFilters] = useState(false)
  const activeFilters = [brand, pos, sort !== 'nome'].filter(Boolean).length
  const [open, setOpen] = useState<string | null>(focus)

  const rows = useQuery((r) => r.listStock({ positionCode: pos || undefined }), [pos])
  const positions = useQuery((r) => r.listPositions(), [])
  const present = useQuery(async (r) => {
    const [m, w] = await Promise.all([r.getMap(), r.listWaiting()])
    return [...m.flatMap((x) => x.bottles), ...w]
  }, [])

  const brands = useMemo(() => [...new Set((rows.data ?? []).map((r) => r.perfume.brand))].sort(), [rows.data])
  const list = useMemo(() => {
    const words = q
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean)
    const out = (rows.data ?? []).filter((r) => {
      if (focus && r.perfume.id !== focus && variantKey(r.perfume) !== focus) return false
      if (brand && r.perfume.brand !== brand) return false
      const hay = `${r.perfume.brand} ${r.perfume.name} ${r.perfume.tester ? 'tester ' : ''}${r.perfume.volumeMl}`
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .toLowerCase()
      return words.every((w) => hay.includes(w))
    })
    if (sort === 'saldo') out.sort((a, b) => b.total - a.total)
    if (sort === 'valor') out.sort((a, b) => (b.value ?? 0) - (a.value ?? 0))
    if (sort === 'parado') out.sort((a, b) => (a.lastMoveAt ?? '').localeCompare(b.lastMoveAt ?? ''))
    return out
  }, [rows.data, q, brand, sort, focus])

  const totals = useMemo(
    () => ({
      bottles: list.reduce((s, r) => s + r.total, 0),
      waiting: list.reduce((s, r) => s + r.waiting, 0),
      value: list.reduce((s, r) => s + (r.value ?? 0), 0),
    }),
    [list],
  )

  const bottlesOf = (key: string): Bottle[] => (present.data ?? []).filter((b) => variantKey(b.perfume) === key).sort((a, b) => a.code.localeCompare(b.code))

  const exportar = () =>
    exportXlsx(`estoque-lacrados-${today()}.xlsx`, [
      {
        sheet: 'Estoque',
        header: ['Marca', 'Perfume', 'ml', 'Saldo', 'Aguardando guarda', 'Posições', ...(cost ? ['Custo médio', 'Valor'] : [])],
        rows: list.map((r) => [
          r.perfume.brand,
          bottleName(r.perfume),
          r.perfume.volumeMl,
          r.total,
          r.waiting,
          r.byPosition.map((p) => `${p.code} (${p.count})`).join(', '),
          ...(cost ? [r.avgCost, r.value] : []),
        ]),
        widths: [22, 30, 12, 6, 8, 12, 28, 12, 12],
      },
    ])

  return (
    <div className="rise">
      <PageHeader
        title="Estoque"
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => openMap(mapPos)}>
              <LayoutGrid size={16} /> Ver o mapa
            </Button>
            <Button variant="secondary" onClick={exportar} disabled={!list.length}>
              <Download size={16} /> Planilha
            </Button>
          </div>
        }
      />

      <div className={cx('mb-5 grid gap-3', cost ? 'grid-cols-2 lg:grid-cols-4' : 'grid-cols-3')}>
        <Stat tone="brand" label="Frascos lacrados" value={int(totals.bottles)} hint={`${int(list.length)} perfumes diferentes`} />
        <Stat label="Aguardando guarda" value={int(totals.waiting)} hint="etiquetados, fora da prateleira" />
        <Stat label="Posições em uso" value={int(new Set(list.flatMap((r) => r.byPosition.map((p) => p.code))).size)} />
        {cost && <Stat tone="accent" label="Valor em estoque" value={brl(totals.value)} hint="pelo custo de cada frasco" />}
      </div>

      <Card className="mb-4 space-y-3 p-3">
        <div className="flex items-center gap-2">
          <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-md border border-line px-3 focus-within:border-brand">
            <Search size={16} className="shrink-0 text-faint" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filtrar por nome ou marca" aria-label="Filtrar por nome ou marca" className="min-w-0 flex-1 bg-transparent text-body outline-none" />
          </label>
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            aria-expanded={showFilters}
            aria-controls="estoque-filtros"
            className={cx(
              'inline-flex h-11 shrink-0 items-center gap-2 rounded-md border px-3.5 text-caption font-semibold transition',
              showFilters || activeFilters ? 'border-brand bg-brand-50 text-brand' : 'border-line text-muted hover:border-brand hover:text-brand',
            )}
          >
            <SlidersHorizontal size={16} />
            Filtros
            {activeFilters > 0 && <span className="num grid size-5 place-items-center rounded-full bg-brand text-micro font-bold text-white">{activeFilters}</span>}
          </button>
        </div>
        {showFilters && (
          <div id="estoque-filtros" className="grid gap-3 sm:grid-cols-3">
            <Select value={brand} onChange={(e) => setBrand(e.target.value)} className="h-11 text-body" aria-label="Marca">
              <option value="">Todas as marcas</option>
              {brands.map((b) => (
                <option key={b}>{b}</option>
              ))}
            </Select>
            <Select value={pos} onChange={(e) => setPos(e.target.value)} className="h-11 text-body" aria-label="Posição">
              <option value="">Todas as posições</option>
              {positions.data?.map((p) => (
                <option key={p.id} value={p.code}>
                  {p.code}
                </option>
              ))}
            </Select>
            <Select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className="h-11 text-body" aria-label="Ordenar">
              <option value="nome">Ordenar: marca e nome</option>
              <option value="saldo">Ordenar: maior saldo</option>
              <option value="parado">Ordenar: parado há mais tempo</option>
              {cost && <option value="valor">Ordenar: maior valor</option>}
            </Select>
            {activeFilters > 0 && (
              <button
                type="button"
                onClick={() => {
                  setBrand('')
                  setPos('')
                  setSort('nome')
                }}
                className="inline-flex h-9 items-center gap-1.5 justify-self-start px-1 text-micro font-bold text-muted hover:text-brand sm:col-span-3"
              >
                <X size={13} /> Limpar filtros
              </button>
            )}
          </div>
        )}
        {focus && (
          <button
            onClick={() => {
              params.delete('perfume')
              setParams(params, { replace: true })
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-accent-50 px-3 text-micro font-bold text-accent-ink ring-1 ring-accent"
          >
            Só o perfume buscado <X size={13} />
          </button>
        )}
      </Card>

      {rows.loading && !rows.data ? (
        <Skeleton className="h-96" />
      ) : !list.length ? (
        <Empty icon={<Search size={22} />} title="Nenhum perfume com esses filtros" />
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[760px] text-left text-caption">
            <thead className="border-b border-line bg-surface text-micro font-bold uppercase tracking-wide text-muted">
              <tr>
                <th className="px-5 py-3">Perfume</th>
                <th className="px-3 py-3 text-right">Saldo</th>
                <th className="px-3 py-3">Onde está</th>
                {cost && <th className="px-3 py-3 text-right">Custo médio</th>}
                {cost && <th className="px-3 py-3 text-right">Valor</th>}
                <th className="px-3 py-3">Última mov.</th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {list.map((r) => {
                const key = variantKey(r.perfume)
                const isOpen = open === key
                return (
                  <Fragment key={key}>
                    <tr className={cx('cursor-pointer transition hover:bg-surface', isOpen && 'bg-brand-50/60')} onClick={() => setOpen(isOpen ? null : key)}>
                      <td className="max-w-[320px] px-5 py-3">
                        <PerfumeName p={r.perfume} />
                      </td>
                      <td className="num px-3 py-3 text-right text-body font-extrabold text-brand">{r.total}</td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {r.byPosition.map((p) => (
                            <PosChip
                              key={p.code}
                              code={p.code}
                              count={p.count}
                              onClick={() => openMap(p.code, key)}
                            />
                          ))}
                          {r.waiting > 0 && <Badge tone="accent">{r.waiting} aguardando</Badge>}
                        </div>
                      </td>
                      {cost && <td className="num px-3 py-3 text-right">{r.avgCost != null ? brl(r.avgCost) : '—'}</td>}
                      {cost && <td className="num px-3 py-3 text-right font-semibold">{r.value != null ? brl(r.value) : '—'}</td>}
                      <td className="whitespace-nowrap px-3 py-3 text-muted">{r.lastMoveAt ? ago(r.lastMoveAt) : '—'}</td>
                      <td className="pr-4">
                        <ChevronDown size={16} className={cx('text-faint transition', isOpen && 'rotate-180')} />
                      </td>
                    </tr>
                    {isOpen && (
                      <tr className="bg-brand-50/40">
                        <td colSpan={cost ? 7 : 5} className="px-5 pb-4 pt-1">
                          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                            {bottlesOf(key).map((b) => (
                              <div key={b.code} className="flex items-center gap-3 rounded-md border border-line bg-white px-3 py-2">
                                <span className="num font-bold text-brand">{b.code}</span>
                                {b.positionCode ? <PosChip code={b.positionCode} /> : <StatusBadge status={b.status} />}
                                {b.contentMl != null && <Badge tone="warning">{b.contentMl} ml</Badge>}
                                <span className="ml-auto text-right text-micro text-muted">
                                  {cost && b.cost != null && <span className="num block font-semibold text-ink">{brl(b.cost)}{b.costEstimated && '*'}</span>}
                                  entrou {fmtDate(b.enteredAt, { day: '2-digit', month: '2-digit' })}
                                </span>
                                <PrintOne frasco={b.code} className="-mr-1" />
                              </div>
                            ))}
                          </div>
                          <p className="mt-2 text-micro text-muted">
                            {cost && bottlesOf(key).some((b) => b.costEstimated) && '* custo estimado (carga inicial sem nota).'}
                          </p>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </Card>
      )}

      <Sheet wide open={mapOpen} onClose={closeMap} title={mapPos ? `Mapa do estoque · ${mapPos}` : 'Mapa do estoque'}>
        <MapaView
          pos={mapPos}
          onPos={(c) => setQuery({ pos: c })}
          perfumeId={mapPerfume}
          onClearPerfume={() => setQuery({ mapaPerfume: null })}
        />
      </Sheet>
    </div>
  )
}
