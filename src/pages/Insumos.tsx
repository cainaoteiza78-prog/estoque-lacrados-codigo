import { Download, Minus, Plus, Printer, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { ConfirmDelete } from '../components/Apagar'
import { Barcode } from '../components/Barcode'
import { LabelBox, LABELS_PER_SHEET, PrintSheets } from '../components/LabelSheet'
import { ScanFeedback, ScanInput, feedback, type FeedbackMsg } from '../components/scan'
import { Badge, Button, Card, Empty, Field, IconButton, Input, Notice, PageHeader, Segmented, Select, Sheet, Skeleton, Textarea, cx, type Tone } from '../components/ui'
import { supplyBarcode, supplyBoxBarcode, type Permission, type Supply, type SupplyMoveKind, type SupplyRow } from '../data/contract'
import { useAction, useQuery, useRepo } from '../data/repo'
import { supplyScan } from '../lib/codes'
import { exportXlsx } from '../lib/export'
import { ago, daysAgo, fmtDateTime, int, plural, today } from '../lib/format'
import { useOnScan } from '../lib/scanner'
import { beep } from '../lib/sound'

// Insumos (tampas, frascos vazios, válvulas): sem posição na prateleira, o saldo é em unidades.
// Cada insumo tem um código de barras para o pacote (I-TAMPA) e outro para a caixa (I-TAMPA-CX):
// bipa uma vez e ajusta a quantidade.

type Aba = 'saldo' | 'guardar' | 'retirar' | 'historico' | 'cadastro'

const ABAS: { value: Aba; label: string; perm: Permission }[] = [
  { value: 'saldo', label: 'Saldo', perm: 'buscar' },
  { value: 'guardar', label: 'Guardar', perm: 'guardar' },
  { value: 'retirar', label: 'Retirar', perm: 'retirar' },
  { value: 'historico', label: 'Histórico', perm: 'historico' },
  { value: 'cadastro', label: 'Cadastro', perm: 'cadastros' },
]

const MOVE_KIND: Record<SupplyMoveKind, { label: string; tone: Tone }> = {
  entrada: { label: 'Entrada', tone: 'success' },
  saida: { label: 'Saída', tone: 'brand' },
  ajuste: { label: 'Ajuste', tone: 'warning' },
}

/** "pacote de 400 un · caixa de 6.000 un" */
const sizesLabel = (s: Supply) => `pacote de ${int(s.packSize)} un${s.boxSize ? ` · caixa de ${int(s.boxSize)} un` : ''}`

/** "7 pacotes" · "6 pacotes + 350 un" */
function packsLabel(units: number, packSize: number) {
  const full = Math.floor(units / packSize)
  const rest = units - full * packSize
  if (!full) return `${int(rest)} un avulsas`
  return `${plural(full, 'pacote', 'pacotes')}${rest ? ` + ${int(rest)} un` : ''}`
}

export function Insumos() {
  const { can } = useRepo()
  const [params, setParams] = useSearchParams()
  const abas = ABAS.filter((a) => can(a.perm))
  const pedida = params.get('aba') as Aba | null
  const aba = abas.find((a) => a.value === pedida)?.value ?? 'saldo'
  const trocar = (v: Aba) => setParams({ aba: v }, { replace: true })

  return (
    <div className="rise">
      <PageHeader title="Insumos" />
      <Segmented className="mb-5" value={aba} onChange={trocar} options={abas} />
      {aba === 'saldo' && <Saldo highlight={params.get('i')} />}
      {aba === 'guardar' && <Operacao key="in" mode="in" />}
      {aba === 'retirar' && <Operacao key="out" mode="out" />}
      {aba === 'historico' && <Historico />}
      {aba === 'cadastro' && <Cadastro />}
    </div>
  )
}

// ---------------------------------------------------------------- saldo

function Saldo({ highlight }: { highlight: string | null }) {
  const { can } = useRepo()
  const rows = useQuery((r) => r.listSupplies(), [])
  const [contar, setContar] = useState<SupplyRow | null>(null)
  const [imprimir, setImprimir] = useState<Supply | null>(null)
  const lido = highlight?.toUpperCase() ?? null
  const desconhecido = lido && rows.data && !rows.data.some((x) => x.supply.code === lido)

  if (rows.loading && !rows.data) return <Skeleton className="h-72" />
  if (!rows.data?.length) return <Empty title="Nenhum insumo cadastrado" />
  return (
    <div className="space-y-3">
      {desconhecido && <Notice>O código I-{lido} não é de nenhum insumo cadastrado.</Notice>}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {rows.data.map((x) => {
          const on = x.supply.code === lido
          return (
            <Card key={x.supply.id} className={cx('flex flex-col gap-3', on && 'ring-2 ring-brand')}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-body font-bold text-ink">{x.supply.name}</p>
                  <p className="num text-micro text-muted">
                    {supplyBarcode(x.supply.code)} · {sizesLabel(x.supply)}
                  </p>
                </div>
                {can('compras') && (
                  <IconButton label={`Imprimir etiqueta de ${x.supply.name}`} onClick={() => setImprimir(x.supply)} className="size-9 text-faint">
                    <Printer size={16} />
                  </IconButton>
                )}
              </div>
              <div>
                <p className={cx('num text-display leading-none', x.units === 0 ? 'text-faint' : 'text-brand')}>{int(x.units)}</p>
                <p className="mt-1 text-caption text-muted">un · {x.units ? packsLabel(x.units, x.supply.packSize) : 'sem estoque'}</p>
              </div>
              <div className="mt-auto flex items-center justify-between gap-2 border-t border-line pt-2">
                <span className="text-micro text-faint">{x.lastMoveAt ? `Último registro ${ago(x.lastMoveAt)}` : 'Sem registros'}</span>
                {can('inventario') && (
                  <Button size="sm" variant="ghost" onClick={() => setContar(x)}>
                    Contar
                  </Button>
                )}
              </div>
            </Card>
          )
        })}
      </div>
      {contar && <ContarSheet row={contar} onClose={() => setContar(null)} />}
      {imprimir && <EtiquetasSheet supply={imprimir} onClose={() => setImprimir(null)} />}
    </div>
  )
}

/** Contagem física: o saldo passa a ser o que foi contado, com o motivo da diferença. */
function ContarSheet({ row, onClose }: { row: SupplyRow; onClose: () => void }) {
  const [units, setUnits] = useState<number | null>(row.units)
  const [note, setNote] = useState('')
  const act = useAction()
  const diff = units == null ? 0 : units - row.units
  return (
    <Sheet open onClose={onClose} title={`Contar ${row.supply.name}`}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (units != null) act.run((r) => r.adjustSupply(row.supply.id, units, note), onClose)
        }}
      >
        <p className="text-caption text-muted">
          No sistema: <b className="num text-ink">{int(row.units)} un</b>
        </p>
        <QtyEditor packSize={row.supply.packSize} units={units} onChange={setUnits} allowZero />
        {units != null && diff !== 0 && (
          <p className={cx('num text-caption font-semibold', diff > 0 ? 'text-success' : 'text-danger')}>
            {diff > 0 ? '+' : '−'}
            {int(Math.abs(diff))} un
          </p>
        )}
        <Field label="Motivo da diferença">
          {(id) => <Textarea id={id} value={note} onChange={(e) => setNote(e.target.value)} className="min-h-20" placeholder="Ex.: pacote rasgado, contagem do mês" />}
        </Field>
        {act.error && <Notice>{act.error}</Notice>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={act.busy || units == null || diff === 0 || note.trim().length < 5}>
            {act.busy ? 'Salvando…' : 'Ajustar saldo'}
          </Button>
        </div>
      </form>
    </Sheet>
  )
}

// ---------------------------------------------------------------- guardar e retirar

interface Line {
  supply: Supply
  /** null = campo vazio enquanto a pessoa digita */
  units: number | null
}

function Operacao({ mode }: { mode: 'in' | 'out' }) {
  const { repo, refresh } = useRepo()
  const rows = useQuery((r) => r.listSupplies(), [])
  const [lines, setLines] = useState<Line[]>([])
  const [msg, setMsg] = useState<FeedbackMsg | null>(null)
  const [busy, setBusy] = useState(false)
  const saldo = (id: string) => rows.data?.find((x) => x.supply.id === id)?.units ?? 0

  const lerPacote = (raw: string, data: SupplyRow[]) => {
    const lido = supplyScan(raw, data.map((x) => x.supply.code))
    const code = lido?.code
    const row = code ? data.find((x) => x.supply.code === code) : undefined
    if (!row || (lido!.box && !row.supply.boxSize)) {
      beep.error()
      const nome = row ? `${supplyBoxBarcode(row.supply.code)} não é de nenhuma caixa` : `Código I-${code} não é de nenhum insumo`
      return setMsg(feedback('error', code ? nome : `Não reconheci "${raw.trim()}"`, code ? undefined : 'Bipe a etiqueta de um pacote ou de uma caixa de insumo.'))
    }
    const s = row.supply
    const box = lido!.box
    const add = box ? s.boxSize! : s.packSize
    const what = box ? `${plural(Math.round(s.boxSize! / s.packSize), 'pacote', 'pacotes')}, ${int(add)} un` : `${int(add)} un`
    beep.ok()
    // bipar de novo o mesmo insumo soma mais um pacote (ou mais uma caixa)
    const ja = lines.find((l) => l.supply.id === s.id)
    setLines((ls) => (ls.some((l) => l.supply.id === s.id) ? ls.map((l) => (l.supply.id === s.id ? { ...l, units: (l.units ?? 0) + add } : l)) : [{ supply: s, units: add }, ...ls]))
    setMsg(feedback('ok', s.name, ja ? `Mais 1 ${box ? 'caixa' : 'pacote'} (${what})` : `${box ? 'Caixa' : 'Pacote'} de ${what}`))
  }

  // bipe que chega antes da lista de insumos carregar espera por ela (não se perde)
  const pending = useRef<string[]>([])
  useOnScan((raw) => {
    if (busy) return
    if (!rows.data) return void pending.current.push(raw)
    lerPacote(raw, rows.data)
  })
  useEffect(() => {
    if (!rows.data || !pending.current.length) return
    const fila = pending.current
    pending.current = []
    fila.forEach((raw) => lerPacote(raw, rows.data!))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows.data])

  const total = lines.reduce((t, l) => t + (l.units ?? 0), 0)
  const invalid = lines.some((l) => !l.units || (mode === 'out' && l.units > saldo(l.supply.id)))

  const confirmar = async () => {
    setBusy(true)
    try {
      const payload = lines.map((l) => ({ supplyId: l.supply.id, units: l.units ?? 0 }))
      await (mode === 'in' ? repo.supplyIn(payload) : repo.supplyOut(payload))
      beep.done()
      setMsg(
        feedback(
          'ok',
          `${mode === 'in' ? 'Entrada registrada' : 'Saída registrada'}: ${int(total)} un`,
          lines.map((l) => `${l.supply.name} ${int(l.units ?? 0)} un`).join(' · '),
        ),
      )
      setLines([])
      refresh()
    } catch (e) {
      beep.error()
      setMsg(feedback('error', mode === 'in' ? 'Não deu para guardar' : 'Não deu para retirar', e instanceof Error ? e.message : String(e)))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-4">
        <ScanInput placeholder="Bipe o pacote ou a caixa" />
        <ScanFeedback msg={msg} />
        <Card className="p-0">
          <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
            <p className="text-section">
              {mode === 'in' ? 'Entrando' : 'Saindo'} <span className="num text-muted">· {int(total)} un</span>
            </p>
            {lines.length > 0 && (
              <Button size="sm" variant="ghost" onClick={() => setLines([])}>
                Limpar
              </Button>
            )}
          </div>
          {lines.length === 0 ? (
            <p className="px-5 py-8 text-center text-caption text-muted">Nada bipado ainda.</p>
          ) : (
            <ul className="divide-y divide-line">
              {lines.map((l) => {
                const have = saldo(l.supply.id)
                const over = mode === 'out' && (l.units ?? 0) > have
                return (
                  <li key={l.supply.id} className="flash flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4 sm:px-5">
                    <div className="min-w-[160px] flex-1">
                      <p className="text-body font-bold text-ink">{l.supply.name}</p>
                      <p className="num text-micro text-muted">
                        {sizesLabel(l.supply)} · no estoque: {int(have)} un
                      </p>
                      {over && <p className="mt-1 text-micro font-semibold text-danger">Mais do que o saldo</p>}
                    </div>
                    <div className="flex items-end gap-1">
                      <QtyEditor packSize={l.supply.packSize} units={l.units} onChange={(u) => setLines((ls) => ls.map((x) => (x.supply.id === l.supply.id ? { ...x, units: u } : x)))} />
                      <IconButton label={`Tirar ${l.supply.name} da lista`} onClick={() => setLines((ls) => ls.filter((x) => x.supply.id !== l.supply.id))}>
                        <Trash2 size={16} />
                      </IconButton>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
          {lines.length > 0 && (
            <div className="border-t border-line p-4">
              <Button block size="lg" disabled={busy || invalid} onClick={confirmar}>
                {busy ? 'Registrando…' : `Confirmar ${mode === 'in' ? 'entrada' : 'saída'}: ${int(total)} un`}
              </Button>
            </div>
          )}
        </Card>
      </div>
      <aside>
        <Card className="p-0">
          <p className="border-b border-line px-4 py-2.5 text-caption font-bold text-ink">No estoque</p>
          <ul className="divide-y divide-line">
            {rows.data?.map((x) => (
              <li key={x.supply.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-caption">
                <span className="min-w-0 truncate">{x.supply.name}</span>
                <span className="num shrink-0 font-bold text-brand">{int(x.units)} un</span>
              </li>
            ))}
          </ul>
        </Card>
      </aside>
    </div>
  )
}

/** Campo de número que não briga com a digitação: só reescreve o texto quando o valor muda por fora. */
function NumInput({ value, onValue, decimal = false, ...rest }: { value: number | null; onValue: (n: number | null) => void; decimal?: boolean } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const show = (n: number | null) => (n == null ? '' : decimal ? String(Math.round(n * 100) / 100).replace('.', ',') : String(n))
  const [text, setText] = useState(show(value))
  // valor que este campo já mostra: se o de fora mudar (botão +, outro campo), o texto acompanha na hora
  const [mine, setMine] = useState(value)
  if (value !== mine) {
    setMine(value)
    setText(show(value))
  }
  return (
    <Input
      {...rest}
      inputMode={decimal ? 'decimal' : 'numeric'}
      value={text}
      onChange={(e) => {
        const t = decimal ? e.target.value.replace(/[^\d,.]/g, '') : e.target.value.replace(/\D/g, '')
        setText(t)
        const n = t === '' ? null : Number(t.replace(',', '.'))
        const v = n == null || Number.isNaN(n) ? null : n
        setMine(v)
        onValue(v)
      }}
    />
  )
}

/** Pacotes (com − e +) e unidades: mexer num atualiza o outro. */
function QtyEditor({ packSize, units, onChange, allowZero = false }: { packSize: number; units: number | null; onChange: (u: number | null) => void; allowZero?: boolean }) {
  const packs = units == null ? null : units / packSize
  const min = allowZero ? 0 : 1
  const step = (d: number) => {
    const full = Math.floor((units ?? 0) / packSize)
    const next = Math.max(0, (d > 0 ? full + 1 : Math.ceil((units ?? 0) / packSize) - 1) * packSize)
    onChange(next < min ? (allowZero ? 0 : packSize) : next)
  }
  return (
    <div className="flex items-end gap-3">
      <div>
        <p className="mb-1 text-micro font-semibold text-muted">Pacotes</p>
        <div className="flex items-center gap-1">
          <IconButton label="Um pacote a menos" onClick={() => step(-1)} className="size-11 border border-line">
            <Minus size={16} />
          </IconButton>
          <div className="w-16">
            <NumInput
              decimal
              value={packs}
              onValue={(p) => onChange(p == null ? null : Math.round(p * packSize))}
              aria-label="Pacotes"
              className="num h-11 px-2 text-center text-body font-bold"
            />
          </div>
          <IconButton label="Um pacote a mais" onClick={() => step(1)} className="size-11 border border-line">
            <Plus size={16} />
          </IconButton>
        </div>
      </div>
      <div>
        <p className="mb-1 text-micro font-semibold text-muted">Unidades</p>
        <div className="w-24 sm:w-28">
          <NumInput value={units} onValue={(u) => onChange(u == null ? null : Math.floor(u))} aria-label="Unidades" className="num h-11 text-right text-body font-bold" />
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- histórico

const PRESETS = [
  { v: '7', label: 'Últimos 7 dias' },
  { v: '30', label: 'Últimos 30 dias' },
  { v: '90', label: 'Últimos 90 dias' },
]

function Historico() {
  const [preset, setPreset] = useState('30')
  const [supplyId, setSupplyId] = useState('')
  const period = { from: daysAgo(Number(preset) - 1), to: today() }
  const rows = useQuery((r) => r.listSupplies(), [])
  const moves = useQuery((r) => r.listSupplyMoves({ period, supplyId: supplyId || undefined }), [period.from, period.to, supplyId])

  const exportar = () =>
    exportXlsx(`insumos-${period.from}-a-${period.to}.xlsx`, [
      {
        sheet: 'Insumos',
        header: ['Data e hora', 'Tipo', 'Insumo', 'Unidades', 'Saldo depois', 'Pessoa', 'Entrou com', 'Motivo'],
        rows: (moves.data ?? []).map((m) => [fmtDateTime(m.at), MOVE_KIND[m.kind].label, m.supplyName, m.kind === 'saida' ? -m.units : m.units, m.balanceAfter, m.userName, m.via === 'cartao' ? 'cartão' : 'senha', m.note]),
        widths: [16, 10, 26, 10, 12, 20, 11, 40],
      },
    ])

  return (
    <div>
      <Card className="mb-4 flex flex-wrap items-center gap-3 p-3">
        <div className="w-full sm:w-52">
          <Select value={preset} onChange={(e) => setPreset(e.target.value)} className="h-11 text-body" aria-label="Período">
            {PRESETS.map((p) => (
              <option key={p.v} value={p.v}>
                {p.label}
              </option>
            ))}
          </Select>
        </div>
        <div className="w-full sm:w-64">
          <Select value={supplyId} onChange={(e) => setSupplyId(e.target.value)} className="h-11 text-body" aria-label="Insumo">
            <option value="">Todos os insumos</option>
            {rows.data?.map((x) => (
              <option key={x.supply.id} value={x.supply.id}>
                {x.supply.name}
              </option>
            ))}
          </Select>
        </div>
        <Button variant="secondary" onClick={exportar} disabled={!moves.data?.length} className="sm:ml-auto">
          <Download size={16} /> Exportar planilha
        </Button>
      </Card>
      {moves.loading && !moves.data ? (
        <Skeleton className="h-72" />
      ) : !moves.data?.length ? (
        <Empty title="Nenhum registro com esses filtros" />
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[760px] text-left text-caption">
            <thead className="border-b border-line bg-surface text-micro font-bold uppercase tracking-wide text-muted">
              <tr>
                <th className="px-5 py-3">Quando</th>
                <th className="px-3 py-3">Tipo</th>
                <th className="px-3 py-3">Insumo</th>
                <th className="px-3 py-3 text-right">Unidades</th>
                <th className="px-3 py-3 text-right">Saldo</th>
                <th className="px-3 py-3">Quem</th>
                <th className="px-3 py-3">Motivo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {moves.data.map((m) => {
                const signed = m.kind === 'saida' ? -m.units : m.units
                return (
                  <tr key={m.id} className="align-top hover:bg-surface">
                    <td className="num whitespace-nowrap px-5 py-2.5 text-muted">{fmtDateTime(m.at)}</td>
                    <td className="px-3 py-2.5">
                      <Badge tone={MOVE_KIND[m.kind].tone}>{MOVE_KIND[m.kind].label}</Badge>
                    </td>
                    <td className="px-3 py-2.5 font-semibold">{m.supplyName}</td>
                    <td className={cx('num whitespace-nowrap px-3 py-2.5 text-right font-bold', signed < 0 ? 'text-danger' : 'text-success')}>
                      {signed > 0 ? '+' : '−'}
                      {int(Math.abs(signed))}
                    </td>
                    <td className="num px-3 py-2.5 text-right text-muted">{int(m.balanceAfter)}</td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      {m.userName}
                      <span className="block text-micro text-muted">{m.via === 'cartao' ? 'cartão' : 'senha'}</span>
                    </td>
                    <td className="max-w-[260px] px-3 py-2.5 text-micro text-muted">{m.note}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- cadastro e etiquetas

function Cadastro() {
  const { can } = useRepo()
  const rows = useQuery((r) => r.listSupplies(), [])
  const act = useAction()
  const [name, setName] = useState('')
  const [pack, setPack] = useState<number | null>(null)
  const [box, setBox] = useState<number | null>(null)
  const [code, setCode] = useState('')
  const [apagar, setApagar] = useState<Supply | null>(null)
  const [imprimir, setImprimir] = useState<Supply | null>(null)

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
      <Card className="p-0">
        {rows.loading && !rows.data ? (
          <Skeleton className="m-4 h-40" />
        ) : (
          <ul className="divide-y divide-line">
            {rows.data?.map((x) => (
              <li key={x.supply.id} className="flex items-center gap-3 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-body font-semibold text-ink">{x.supply.name}</p>
                  <p className="num text-micro text-muted">
                    {supplyBarcode(x.supply.code)} · {sizesLabel(x.supply)}
                  </p>
                </div>
                {can('compras') && (
                  <Button size="sm" variant="secondary" onClick={() => setImprimir(x.supply)}>
                    <Printer size={14} /> Etiqueta
                  </Button>
                )}
                <IconButton label={`Apagar ${x.supply.name}`} onClick={() => setApagar(x.supply)}>
                  <Trash2 size={16} />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            act.run(
              (r) => r.saveSupply({ name, packSize: pack ?? 0, boxSize: box || null, code }),
              () => {
                setName('')
                setPack(null)
                setBox(null)
                setCode('')
              },
            )
          }}
        >
          <p className="text-section">Insumo novo</p>
          <Field label="Nome">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Tampa dourada" />}</Field>
          <Field label="Unidades por pacote">{(id) => <NumInput id={id} value={pack} onValue={setPack} className="num" placeholder="Ex.: 400" />}</Field>
          <Field label="Unidades por caixa (opcional)">{(id) => <NumInput id={id} value={box} onValue={setBox} className="num" placeholder="Ex.: 6000" />}</Field>
          <Field label="Código de barras">
            {(id) => (
              <div className="flex items-center gap-2">
                <span className="num text-body font-bold text-muted">I-</span>
                <Input id={id} value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10))} className="num" placeholder="TAMPAD" />
              </div>
            )}
          </Field>
          {act.error && <Notice>{act.error}</Notice>}
          <Button type="submit" block disabled={act.busy || !name.trim() || !pack || !code}>
            {act.busy ? 'Salvando…' : 'Cadastrar insumo'}
          </Button>
        </form>
      </Card>

      {apagar && (
        <ConfirmDelete
          open
          title={`Apagar ${apagar.name}`}
          text={`O insumo ${apagar.name} (${supplyBarcode(apagar.code)}) sai do cadastro.`}
          onClose={() => setApagar(null)}
          run={(r) => r.removeSupply(apagar.id)}
        />
      )}
      {imprimir && <EtiquetasSheet supply={imprimir} onClose={() => setImprimir(null)} />}
    </div>
  )
}

type Embalagem = 'pacote' | 'caixa'

/** "Caixa de Válvula recrave 15 mm (2.000 un)" em cima, o código de barras e o código embaixo dele. */
function SupplyLabel({ supply, kind }: { supply: Supply; kind: Embalagem }) {
  const box = kind === 'caixa'
  const code = box ? supplyBoxBarcode(supply.code) : supplyBarcode(supply.code)
  return (
    <LabelBox>
      <span className="line-clamp-2 w-full text-center text-[3.4mm] font-semibold leading-[1.15]">
        {box ? 'Caixa' : 'Pacote'} de {supply.name}
      </span>
      <span className="num text-[3.4mm] font-semibold leading-[1.15]">({int(box ? supply.boxSize! : supply.packSize)} un)</span>
      <Barcode value={code} height={50} module={2} className="mt-[1.2mm] h-[13mm] w-[44mm]" />
      <span className="num mt-[1mm] text-[4.2mm] font-bold leading-none tracking-[0.06em]">{code}</span>
    </LabelBox>
  )
}

function EtiquetasSheet({ supply, onClose }: { supply: Supply; onClose: () => void }) {
  const [kind, setKind] = useState<Embalagem>('pacote')
  const [copies, setCopies] = useState<number | null>(1)
  const n = Math.min(200, Math.max(1, copies ?? 1))
  return (
    <Sheet
      open
      onClose={onClose}
      title={`Etiqueta · ${supply.name}`}
      footer={
        <Button block size="lg" onClick={() => window.print()} disabled={!copies}>
          <Printer size={18} /> Imprimir {plural(n, 'etiqueta', 'etiquetas')}
        </Button>
      }
    >
      <div className="space-y-4">
        {supply.boxSize != null && (
          <Segmented
            value={kind}
            onChange={setKind}
            options={[
              { value: 'pacote', label: `Pacote (${int(supply.packSize)} un)` },
              { value: 'caixa', label: `Caixa (${int(supply.boxSize)} un)` },
            ]}
          />
        )}
        <div className="flex justify-center rounded-lg bg-surface py-6">
          <div className="[zoom:1.4]">
            <SupplyLabel supply={supply} kind={kind} />
          </div>
        </div>
        <Field label={`Quantas etiquetas · ${plural(Math.ceil(n / LABELS_PER_SHEET), 'folha', 'folhas')}`}>
          {(id) => (
            <div className="w-32">
              <NumInput id={id} value={copies} onValue={setCopies} className="num" />
            </div>
          )}
        </Field>
      </div>
      <PrintSheets labels={Array.from({ length: n }, (_, i) => <SupplyLabel key={i} supply={supply} kind={kind} />)} />
    </Sheet>
  )
}
