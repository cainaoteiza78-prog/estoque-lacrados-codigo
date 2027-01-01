import { ArrowDown, ArrowUp, CheckCircle2, Pencil, Plus, Printer, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { ConfirmDelete } from '../components/Apagar'
import { Badge, Button, Field, IconButton, Input, Notice, Select, Sheet, Textarea, cx } from '../components/ui'
import { positionBarcode, SHELF_COLS, SHELF_MAX_ROWS, type Position, type Section } from '../data/contract'
import { useAction, useQuery } from '../data/repo'
import { plural } from '../lib/format'

/** lotação sugerida ao criar uma posição nova */
const CAPACITY = { nicho: 10, secao: 14 }

/** posição nova: a casa da prateleira onde foi clicado, ou a seção */
type NewSpot = { kind: 'nicho'; row: number; col: number } | { kind: 'secao'; sectionId: string }

/**
 * Cadastros › Posições e etiquetas: o estoque desenhado de cima para baixo.
 * As seções (em cima da prateleira, caixas…) são cadastradas aqui: dá para criar, renomear,
 * subir/descer (inclusive passar para o outro lado da prateleira) e apagar a que está vazia.
 * "+" numa casa vazia da prateleira (inclusive uma linha e uma coluna além das atuais) cria um espaço novo.
 * "Apagar esta posição" (dentro do lápis) apaga um espaço vazio e libera a casa.
 */
export function Posicoes() {
  const navigate = useNavigate()
  const list = useQuery((r) => r.listPositions(), [])
  const sections = useQuery((r) => r.listSections(), [])
  const map = useQuery((r) => r.getMap(), [])
  const [edit, setEdit] = useState<Position | NewSpot | null>(null)
  const [editSection, setEditSection] = useState<Section | 'new' | null>(null)
  const [delSection, setDelSection] = useState<Section | null>(null)
  const [removed, setRemoved] = useState<string | null>(null)
  const [sel, setSel] = useState<Set<string>>(new Set())
  const order = useAction()
  const toggle = (c: string) =>
    setSel((s) => {
      const n = new Set(s)
      if (n.has(c)) n.delete(c)
      else n.add(c)
      return n
    })
  const print = (codes: string[]) => navigate(`/etiquetas?pos=${codes.map(encodeURIComponent).join(',')}`)
  const inside = (code: string) => map.data?.find((c) => c.position.code === code)?.bottles.length ?? 0

  const all = list.data ?? []
  const secs = sections.data ?? []
  const niches = all.filter((p) => p.kind === 'nicho')
  // uma linha e uma coluna a mais que as atuais, para a prateleira poder crescer
  const rows = Math.min(SHELF_MAX_ROWS, Math.max(0, ...niches.map((n) => n.row ?? 0)) + 1)
  const cols = Math.min(SHELF_COLS.length, Math.max(0, ...niches.map((n) => n.col ?? 0)) + 1)
  // pilha do desenho: seções de cima, prateleira, seções de baixo
  const stack = [...secs.filter((x) => x.order < 0), null, ...secs.filter((x) => x.order > 0)]

  const tile = (p: Position, compact = false) => <PosTile key={p.id} p={p} n={inside(p.code)} compact={compact} selected={sel.has(p.code)} onToggle={() => toggle(p.code)} onEdit={() => setEdit(p)} />
  const selectAll = (items: Position[]) => {
    const on = items.length > 0 && items.every((p) => sel.has(p.code))
    return (
      <input
        type="checkbox"
        checked={on}
        disabled={!items.length}
        aria-label="Marcar todas desta parte"
        onChange={() =>
          setSel((s) => {
            const n = new Set(s)
            items.forEach((p) => (on ? n.delete(p.code) : n.add(p.code)))
            return n
          })
        }
        className="size-4 accent-brand"
      />
    )
  }

  const sectionBlock = (x: Section, i: number) => {
    const items = all.filter((p) => p.sectionId === x.id)
    return (
      <section key={x.id}>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5 text-section">
            {selectAll(items)}
            <span className="min-w-0 truncate">{x.name}</span>
            <span className="flex shrink-0">
              <IconButton label={`Subir a seção ${x.name}`} disabled={i === 0 || order.busy} onClick={() => order.run((r) => r.moveSection(x.id, -1))} className="size-9 disabled:opacity-30">
                <ArrowUp size={15} />
              </IconButton>
              <IconButton label={`Descer a seção ${x.name}`} disabled={i === stack.length - 1 || order.busy} onClick={() => order.run((r) => r.moveSection(x.id, 1))} className="size-9 disabled:opacity-30">
                <ArrowDown size={15} />
              </IconButton>
              <IconButton label={`Renomear a seção ${x.name}`} onClick={() => setEditSection(x)} className="size-9">
                <Pencil size={14} />
              </IconButton>
              <IconButton label={`Apagar a seção ${x.name}`} onClick={() => setDelSection(x)} className="size-9 hover:text-danger">
                <Trash2 size={14} />
              </IconButton>
            </span>
          </div>
          <Button size="sm" variant="secondary" onClick={() => setEdit({ kind: 'secao', sectionId: x.id })}>
            <Plus size={14} /> Adicionar posição
          </Button>
        </div>
        {items.length ? (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">{items.map((p) => tile(p))}</div>
        ) : (
          <p className="rounded-md border border-dashed border-line px-4 py-3 text-caption text-muted">Nenhuma posição nesta seção ainda.</p>
        )}
      </section>
    )
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onClick={() => setEditSection('new')}>
          <Plus size={16} /> Nova seção
        </Button>
        <Button disabled={!sel.size} onClick={() => print([...sel])}>
          <Printer size={16} /> Imprimir {sel.size ? plural(sel.size, 'etiqueta', 'etiquetas') : 'etiquetas'}
        </Button>
      </div>

      {removed && (
        <div className="flash flex items-center gap-3 rounded-lg bg-success-50 px-5 py-4 text-success">
          <CheckCircle2 size={24} className="shrink-0" />
          <p className="min-w-0 flex-1 text-body font-bold">
            Posição {removed} apagada. Arranque a etiqueta {positionBarcode(removed)} do lugar.
          </p>
        </div>
      )}
      {order.error && <Notice>{order.error}</Notice>}

      {stack.map((x, i) =>
        x ? (
          sectionBlock(x, i)
        ) : (
          <section key="prateleira">
            <div className="mb-2 flex items-center gap-2.5 text-section">
              {selectAll(niches)}
              Prateleira
            </div>
            <div className="overflow-x-auto pb-1">
              <div className="grid gap-2" style={{ gridTemplateColumns: `20px repeat(${cols}, minmax(92px, 1fr))` }}>
                <span />
                {Array.from({ length: cols }, (_, c) => (
                  <span key={c} className="text-center text-micro font-bold text-muted">
                    {SHELF_COLS[c]}
                  </span>
                ))}
                {Array.from({ length: rows }, (_, r) => (
                  <Row key={r} r={r + 1} cols={cols} niches={niches} render={(p) => tile(p, true)} onAdd={(row, col) => setEdit({ kind: 'nicho', row, col })} />
                ))}
              </div>
            </div>
          </section>
        ),
      )}

      <Sheet open={edit != null} onClose={() => setEdit(null)} title={edit && 'id' in edit ? `Posição ${edit.code}` : 'Novo espaço'}>
        {edit != null && (
          <PositionForm
            key={'id' in edit ? edit.id : edit.kind === 'nicho' ? `n-${edit.row}-${edit.col}` : `s-${edit.sectionId}`}
            initial={'id' in edit ? edit : undefined}
            spot={'id' in edit ? (edit.kind === 'nicho' ? { kind: 'nicho', row: edit.row ?? 1, col: edit.col ?? 1 } : { kind: 'secao', sectionId: edit.sectionId ?? '' }) : edit}
            sections={secs}
            inside={'id' in edit ? inside(edit.code) : 0}
            onDone={() => setEdit(null)}
            onRemoved={(code) => {
              setEdit(null)
              setRemoved(code)
              setSel((s) => {
                const n = new Set(s)
                n.delete(code)
                return n
              })
            }}
          />
        )}
      </Sheet>
      <Sheet open={editSection != null} onClose={() => setEditSection(null)} title={editSection === 'new' ? 'Nova seção' : 'Renomear seção'}>
        {editSection != null && <SectionForm key={editSection === 'new' ? 'new' : editSection.id} initial={editSection === 'new' ? undefined : editSection} onDone={() => setEditSection(null)} />}
      </Sheet>
      {delSection && (
        <ConfirmDelete
          key={delSection.id}
          open
          title="Apagar seção"
          text={
            <>
              Apagar a seção <b className="text-ink">{delSection.name}</b>?
            </>
          }
          run={(r) => r.removeSection(delSection.id)}
          onClose={() => setDelSection(null)}
        />
      )}
    </div>
  )
}

function SectionForm({ initial, onDone }: { initial?: Section; onDone: () => void }) {
  const [name, setName] = useState(initial?.name ?? '')
  const [place, setPlace] = useState<'acima' | 'abaixo'>('acima')
  const act = useAction()
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        act.run((r) => r.saveSection({ id: initial?.id, name, place }), onDone)
      }}
    >
      <Field label="Nome da seção">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Em cima do topo, Embaixo das caixas" autoFocus />}</Field>
      {!initial && (
        <Field label="Onde fica">
          {(id) => (
            <Select id={id} value={place} onChange={(e) => setPlace(e.target.value as 'acima' | 'abaixo')}>
              <option value="acima">Acima de tudo (no topo do desenho)</option>
              <option value="abaixo">Abaixo de tudo (no fim do desenho)</option>
            </Select>
          )}
        </Field>
      )}
      {act.error && <Notice>{act.error}</Notice>}
      <Button type="submit" block disabled={act.busy || !name.trim()}>
        {act.busy ? 'Salvando…' : initial ? 'Salvar nome' : 'Criar seção'}
      </Button>
    </form>
  )
}

function PosTile({ p, n, compact, selected, onToggle, onEdit }: { p: Position; n: number; compact: boolean; selected: boolean; onToggle: () => void; onEdit: () => void }) {
  const edit = (
    <IconButton label={`Editar ${p.code}`} onClick={onEdit} className="size-9">
      <Pencil size={14} />
    </IconButton>
  )
  if (compact)
    return (
      <div className={cx('flex min-h-[96px] min-w-0 flex-col rounded-md border bg-white p-2', selected ? 'border-brand ring-1 ring-brand' : 'border-line', !p.active && 'opacity-60')}>
        <div className="flex items-center gap-1.5">
          <input type="checkbox" checked={selected} onChange={onToggle} className="size-4 accent-brand" aria-label={`Selecionar ${p.code}`} />
          <span className="num text-body font-extrabold text-brand">{p.code}</span>
        </div>
        <p className="num mt-0.5 text-micro text-muted" title="Frascos guardados / quantos cabem">
          {n}/{p.capacity} un.
        </p>
        {!p.active && <Badge className="mt-0.5 self-start">inativa</Badge>}
        <div className="-mb-1 -mr-1 mt-auto flex justify-end">{edit}</div>
      </div>
    )
  return (
    <div className={cx('flex items-center gap-3 rounded-md border bg-white px-3 py-2', selected ? 'border-brand ring-1 ring-brand' : 'border-line')}>
      <input type="checkbox" checked={selected} onChange={onToggle} className="size-4 accent-brand" aria-label={`Selecionar ${p.code}`} />
      <span className="num text-body font-extrabold text-brand">{p.code}</span>
      <span className="flex-1" />
      <span className="num shrink-0 text-micro text-muted" title="Frascos guardados / quantos cabem">
        {n}/{p.capacity} un.
      </span>
      {!p.active && <Badge>inativa</Badge>}
      <span className="-my-1 flex shrink-0">{edit}</span>
    </div>
  )
}

function Row({ r, cols, niches, render, onAdd }: { r: number; cols: number; niches: Position[]; render: (p: Position) => React.ReactNode; onAdd: (row: number, col: number) => void }) {
  return (
    <>
      <span className="grid place-items-center text-micro font-bold text-muted">{r}</span>
      {Array.from({ length: cols }, (_, c) => {
        const n = niches.find((x) => x.row === r && x.col === c + 1)
        if (n) return render(n)
        const code = `${r}${SHELF_COLS[c]}`
        return (
          <button
            key={c}
            type="button"
            onClick={() => onAdd(r, c + 1)}
            aria-label={`Adicionar espaço ${code}`}
            title={`Adicionar espaço ${code}`}
            className="flex min-h-[96px] flex-col items-center justify-center gap-1 rounded-md border border-dashed border-line text-faint transition hover:border-brand hover:bg-brand-50 hover:text-brand"
          >
            <Plus size={18} />
            <span className="num text-micro font-bold">{code}</span>
          </button>
        )
      })}
    </>
  )
}

function PositionForm({
  initial,
  spot,
  sections,
  inside,
  onDone,
  onRemoved,
}: {
  initial?: Position
  spot: NewSpot
  sections: Section[]
  inside: number
  onDone: () => void
  onRemoved: (code: string) => void
}) {
  const nicho = spot.kind === 'nicho'
  const [code, setCode] = useState(initial?.code ?? '')
  const [sectionId, setSectionId] = useState(spot.kind === 'secao' ? spot.sectionId : '')
  const [note, setNote] = useState(initial?.note ?? '')
  const [capacity, setCapacity] = useState(String(initial?.capacity ?? CAPACITY[spot.kind]))
  const [active, setActive] = useState(initial?.active ?? true)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const act = useAction()
  const del = useAction()
  const finalCode = nicho ? `${spot.row}${SHELF_COLS[spot.col - 1]}` : code.trim().toUpperCase()
  return (
    <div className="space-y-4">
      {nicho ? (
        <p className="text-caption text-muted">
          Prateleira · <b className="text-ink">linha {spot.row}, coluna {SHELF_COLS[spot.col - 1]}</b>
        </p>
      ) : (
        <>
          <Field label="Seção">
            {(id) => (
              <Select id={id} value={sectionId} onChange={(e) => setSectionId(e.target.value)}>
                {sections.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Nome curto">
            {(id) => <Input id={id} value={code} disabled={!!initial} onChange={(e) => setCode(e.target.value.toUpperCase())} />}
          </Field>
        </>
      )}
      <Field label="Quantos frascos cabem aqui">
        {(id) => <Input id={id} value={capacity} onChange={(e) => setCapacity(e.target.value.replace(/\D/g, '').slice(0, 3))} inputMode="numeric" className="max-w-[140px]" />}
      </Field>
      <Field label="Descrição (opcional)">{(id) => <Textarea id={id} value={note} onChange={(e) => setNote(e.target.value)} className="min-h-20" placeholder="Onde fica, cor da caixa…" />}</Field>
      {initial && (
        <label className="flex items-center gap-2.5 text-caption">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="size-4 accent-brand" /> Ativa
        </label>
      )}
      {act.error && <Notice>{act.error}</Notice>}
      <Button
        block
        disabled={act.busy || !finalCode || !Number(capacity) || (!nicho && !sectionId)}
        onClick={() =>
          act.run(
            (r) =>
              r.savePosition({
                id: initial?.id,
                code: finalCode,
                kind: spot.kind,
                sectionId: nicho ? null : sectionId,
                row: nicho ? spot.row : null,
                col: nicho ? spot.col : null,
                note,
                capacity: Number(capacity),
                active,
              }),
            onDone,
          )
        }
      >
        Salvar {finalCode && `posição ${finalCode}`}
      </Button>
      {initial && (
        <div className="border-t border-line pt-4">
          {inside > 0 ? (
            <p className="text-micro text-muted">
              Para apagar a posição {initial.code}, guarde antes em outro lugar {inside === 1 ? 'o frasco que está' : `os ${inside} frascos que estão`} nela.
            </p>
          ) : confirmRemove ? (
            <div className="space-y-3 rounded-md bg-danger-50 p-3">
              <p className="text-caption text-danger">
                Apagar a posição <b className="num">{initial.code}</b>? Ela some do cadastro e a etiqueta {positionBarcode(initial.code)} deixa de valer. O histórico dos frascos que passaram por ela continua.
              </p>
              {del.error && <Notice>{del.error}</Notice>}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="danger" disabled={del.busy} onClick={() => del.run((r) => r.removePosition(initial.id), () => onRemoved(initial.code))}>
                  {del.busy ? 'Apagando…' : `Sim, apagar ${initial.code}`}
                </Button>
                <Button size="sm" variant="secondary" disabled={del.busy} onClick={() => setConfirmRemove(false)}>
                  Cancelar
                </Button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmRemove(true)} className="inline-flex items-center gap-1.5 text-caption font-semibold text-danger hover:underline">
              <Trash2 size={14} /> Apagar esta posição
            </button>
          )}
        </div>
      )}
    </div>
  )
}
