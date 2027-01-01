import { Layers, Maximize2, Printer, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { Barcode } from '../components/Barcode'
import { PrintOne } from '../components/PrintOne'
import { Badge, Button, Card, cx, Empty, PageHeader, Sheet, Skeleton } from '../components/ui'
import { positionBarcode, type Position, type Section } from '../data/contract'
import { useQuery, useRepo } from '../data/repo'
import { plural } from '../lib/format'

const COLS = 'ABCDEFGHIJ'

/**
 * Os códigos de barras de todas as posições, no desenho da prateleira.
 * Serve para conferir/reimprimir etiqueta e, se uma etiqueta sumiu, bipar o
 * código direto da tela (botão de ampliar).
 */
export function Codigos() {
  const navigate = useNavigate()
  const { can } = useRepo()
  const canPrint = can('compras') // a tela de impressão fica sob "compras"
  const list = useQuery((r) => r.listPositions(), [])
  const sections = useQuery((r) => r.listSections(), [])
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [zoom, setZoom] = useState<Position | null>(null)

  const all = list.data ?? []
  const match = useMemo(() => {
    const s = q.trim().toUpperCase().replace(/^P-/, '')
    return (p: Position) => !s || p.code.includes(s) || (p.note ?? '').toUpperCase().includes(s)
  }, [q])
  const shown = all.filter(match)
  const niches = shown.filter((p) => p.kind === 'nicho')
  const secs = sections.data ?? []
  const allNiches = all.filter((p) => p.kind === 'nicho')
  const rows = Math.max(1, ...allNiches.map((n) => n.row ?? 1))
  const cols = Math.max(1, ...allNiches.map((n) => n.col ?? 1))

  const toggle = (c: string) =>
    setSel((s) => {
      const n = new Set(s)
      if (n.has(c)) n.delete(c)
      else n.add(c)
      return n
    })
  const print = (codes: string[]) => navigate(`/etiquetas?pos=${codes.map(encodeURIComponent).join(',')}`)

  const tile = (p: Position) => (
    <PositionTile key={p.id} p={p} selectable={canPrint} selected={sel.has(p.code)} onToggle={() => toggle(p.code)} onZoom={() => setZoom(p)} />
  )

  // seções em cima e embaixo da prateleira, na ordem do cadastro
  const sectionBlock = (x: Section) => {
    const items = shown.filter((p) => p.sectionId === x.id)
    if (!items.length) return null
    return (
      <section key={x.id}>
        <Heading icon={<Layers size={13} />}>{x.name}</Heading>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">{items.map(tile)}</div>
      </section>
    )
  }

  return (
    <div className="rise">
      <PageHeader
        title="Códigos das prateleiras"
        action={
          canPrint && (
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" disabled={!all.length} onClick={() => print(all.filter((p) => p.active).map((p) => p.code))}>
                <Printer size={16} /> Imprimir todas
              </Button>
              <Button disabled={!sel.size} onClick={() => print([...sel])}>
                <Printer size={16} /> Imprimir {sel.size ? plural(sel.size, 'selecionada', 'selecionadas') : 'selecionadas'}
              </Button>
            </div>
          )
        }
      />

      <label className="mb-5 flex h-11 max-w-md items-center gap-2 rounded-md border border-line bg-white px-3 focus-within:border-brand">
        <Search size={16} className="text-faint" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filtrar posição (ex.: 2B, T1, CX-01)" className="min-w-0 flex-1 bg-transparent text-body outline-none" aria-label="Filtrar posição" />
      </label>

      {list.loading && !list.data ? (
        <Skeleton className="h-96" />
      ) : !shown.length ? (
        <Empty title={all.length ? 'Nenhuma posição com esse nome' : 'Nenhuma posição cadastrada'}>{all.length ? 'Confira o filtro.' : 'Cadastre as posições em Cadastros › Posições e etiquetas.'}</Empty>
      ) : (
        <div className="space-y-6">
          {secs.filter((x) => x.order < 0).map((x) => sectionBlock(x))}

          {niches.length > 0 && (
            <section>
              <Heading>Prateleira</Heading>
              {/* celular: lista em 2 colunas na ordem 1A, 1B…; do tablet para cima, o desenho da prateleira */}
              <div className="grid grid-cols-2 gap-2 sm:hidden">
                {[...niches].sort((a, b) => (a.row ?? 0) - (b.row ?? 0) || (a.col ?? 0) - (b.col ?? 0)).map(tile)}
              </div>
              <div className="hidden overflow-x-auto pb-1 sm:block">
                <div className="grid min-w-[560px] gap-2" style={{ gridTemplateColumns: `20px repeat(${cols}, minmax(0, 1fr))` }}>
                  <span />
                  {Array.from({ length: cols }, (_, i) => (
                    <span key={i} className="text-center text-micro font-bold text-muted">
                      {COLS[i]}
                    </span>
                  ))}
                  {Array.from({ length: rows }, (_, r) => (
                    <Row key={r} r={r + 1} cols={cols} niches={niches} render={tile} />
                  ))}
                </div>
              </div>
            </section>
          )}

          {secs.filter((x) => x.order > 0).map((x) => sectionBlock(x))}
        </div>
      )}

      <Sheet open={zoom != null} onClose={() => setZoom(null)} title={`Posição ${zoom?.code ?? ''}`} wide>
        {zoom && (
          <div className="flex flex-col items-center gap-4 py-2">
            <span className="num text-[64px] font-extrabold leading-none text-brand">{zoom.code}</span>
            <div className="w-full rounded-lg bg-white p-6 ring-1 ring-line">
              <Barcode value={positionBarcode(zoom.code)} height={120} module={4} className="mx-auto h-40 w-full max-w-[520px]" />
            </div>
            <span className="num text-caption tracking-[0.12em] text-muted">{positionBarcode(zoom.code)}</span>
            <p className="text-center text-caption text-muted">
              {describe(zoom, secs)} · cabem {plural(zoom.capacity, 'frasco', 'frascos')}
            </p>
            {canPrint && (
              <Button variant="secondary" onClick={() => print([zoom.code])}>
                <Printer size={16} /> Imprimir etiqueta
              </Button>
            )}
          </div>
        )}
      </Sheet>
    </div>
  )
}

function Heading({ icon, children }: { icon?: React.ReactNode; children: React.ReactNode }) {
  return <p className="mb-2 flex items-center gap-1.5 text-micro font-bold uppercase tracking-[0.12em] text-muted">{icon}{children}</p>
}

function describe(p: Position, sections: Section[]) {
  if (p.note) return p.note
  if (p.kind === 'nicho' && p.row && p.col) return `linha ${p.row}, coluna ${COLS[p.col - 1]}`
  return (sections.find((x) => x.id === p.sectionId)?.name ?? 'seção').toLowerCase()
}

function PositionTile({ p, selectable, selected, onToggle, onZoom }: { p: Position; selectable: boolean; selected: boolean; onToggle: () => void; onZoom: () => void }) {
  return (
    <Card className={cx('relative flex min-w-0 flex-col items-center gap-1.5 p-3', selected && 'ring-2 ring-brand', !p.active && 'opacity-55')}>
      <div className="flex w-full items-center justify-between gap-1">
        {selectable ? (
          <input type="checkbox" checked={selected} onChange={onToggle} className="size-4 accent-brand" aria-label={`Selecionar ${p.code}`} />
        ) : (
          <span />
        )}
        <span className="num whitespace-nowrap text-lg font-extrabold sm:text-xl leading-none text-brand">{p.code}</span>
        <span className="flex items-center">
          {p.active && <PrintOne pos={p.code} />}
          <button type="button" onClick={onZoom} className="grid size-8 place-items-center rounded-full text-muted hover:bg-brand-50 hover:text-brand" aria-label={`Ampliar código de ${p.code}`} title="Ampliar para bipar da tela">
          <Maximize2 size={15} />
          </button>
        </span>
      </div>
      <button type="button" onClick={onZoom} className="w-full rounded-sm bg-white px-1 py-1.5" aria-label={`Ampliar código de ${p.code}`}>
        <Barcode value={positionBarcode(p.code)} height={40} module={2} className="mx-auto h-12 w-full max-w-[160px]" />
      </button>
      <span className="num text-micro tracking-[0.1em] text-muted">{positionBarcode(p.code)}</span>
      {!p.active && <Badge>inativa</Badge>}
    </Card>
  )
}

function Row({ r, cols, niches, render }: { r: number; cols: number; niches: Position[]; render: (p: Position) => React.ReactNode }) {
  return (
    <>
      <span className="grid place-items-center text-micro font-bold text-muted">{r}</span>
      {Array.from({ length: cols }, (_, c) => {
        const n = niches.find((x) => x.row === r && x.col === c + 1)
        return n ? render(n) : <span key={c} className="rounded-md border border-dashed border-line" />
      })}
    </>
  )
}
