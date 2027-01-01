import { ArrowLeft, Plus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { PdfButton, PdfRow, useInvoiceUrl } from '../components/NotaPdf'
import { BrandPicker } from '../components/BrandPicker'
import { PerfumeForm } from '../components/PerfumeForm'
import { Badge, Button, Card, Empty, Field, IconButton, Input, Notice, PageHeader, Select, SectionTitle, Sheet, Skeleton, cx } from '../components/ui'
import { MAX_VOLUME_ML, type Brand, type Lot, type LotItemInput, type Perfume } from '../data/contract'
import { useAction, useQuery, useRepo } from '../data/repo'
import { brl, int, parseMoney, today } from '../lib/format'

const money = (s: string) => {
  const n = parseMoney(s)
  return n == null || Number.isNaN(n) ? null : n
}

interface Row {
  key: number
  /** vazio = ainda não escolhida (ou deduzida do perfume, ao editar) */
  brandId: string
  perfumeId: string
  quantity: string
  /** volume de cada frasco da linha (ml) */
  volumeMl: string
  /** os frascos da linha vieram abertos: `contentMl` diz quanto veio */
  opened: boolean
  contentMl: string
  /** os frascos da linha são tester */
  tester: boolean
  unitCost: string
}

let k = 0
const blank = (): Row => ({ key: ++k, brandId: '', perfumeId: '', quantity: '1', volumeMl: '', opened: false, contentMl: '', tester: false, unitCost: '' })
const digits = (v: string) => v.replace(/\D/g, '').slice(0, String(MAX_VOLUME_ML).length)

const fmtMoney = (n: number | null) => (n == null ? '' : n.toFixed(2).replace('.', ','))

/** /compras/nova lança; /compras/:id/editar edita um lote em rascunho (etiquetas ainda não impressas). */
export function CompraNova() {
  const { id } = useParams()
  const lot = useQuery((r) => (id ? r.getLot(id) : Promise.resolve(null)), [id])
  if (!id) return <CompraForm />
  if (lot.loading && !lot.data) return <Skeleton className="h-96" />
  if (!lot.data) return <Empty title="Lote não encontrado" />
  if (lot.data.status !== 'rascunho')
    return (
      <Empty title={`O lote ${lot.data.code} não pode mais ser editado`}>
        As etiquetas já foram impressas. <Link to={`/compras/${lot.data.id}`} className="font-semibold text-brand underline">Voltar ao lote</Link>
      </Empty>
    )
  return <CompraForm lot={lot.data} />
}

function CompraForm({ lot }: { lot?: Lot }) {
  const { can } = useRepo()
  const cost = can('ver_custo')
  const navigate = useNavigate()
  const perfumes = useQuery((r) => r.listPerfumes(), [])
  const brands = useQuery((r) => r.listBrands(), [])
  const suppliers = useQuery((r) => r.listSuppliers(), [])
  const [supplierId, setSupplierId] = useState('')
  const [date, setDate] = useState(today())
  const [estimated, setEstimated] = useState(false)
  // PDF da nota: escolhido aqui, enviado depois de salvar a compra
  const [pdf, setPdf] = useState<File | null>(null)
  const [dropPdf, setDropPdf] = useState(false)
  const [pdfError, setPdfError] = useState<string | null>(null)
  const saved = useInvoiceUrl(lot?.id ?? '', lot?.invoiceFile ?? null)
  const [rows, setRows] = useState<Row[]>([blank()])
  // editando: começa com os dados já lançados
  useEffect(() => {
    if (!lot) return
    setSupplierId(lot.supplierId)
    setDate(lot.date)
    setEstimated(lot.costEstimated)
    setRows(
      lot.items.map((it) => ({
        key: ++k,
        brandId: '',
        perfumeId: it.perfume.id,
        quantity: String(it.quantity),
        volumeMl: String(it.perfume.volumeMl),
        opened: it.contentMl != null,
        contentMl: it.contentMl != null ? String(it.contentMl) : '',
        tester: it.perfume.tester,
        unitCost: fmtMoney(it.unitCost),
      })),
    )
  }, [lot])
  const [newPerfumeFor, setNewPerfumeFor] = useState<number | null>(null)
  const [tried, setTried] = useState(false)
  const act = useAction()

  const set = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)))
  const qty = (r: Row) => Math.max(0, Math.floor(Number(r.quantity) || 0))
  const perfumeOf = (r: Row) => perfumes.data?.find((p) => p.id === r.perfumeId)
  /** vazio ou inválido = NaN */
  const num = (v: string) => (v.trim() ? Number(v) : NaN)
  const volInvalid = (r: Row) => !!perfumeOf(r) && !(Number.isInteger(num(r.volumeMl)) && num(r.volumeMl) >= 1 && num(r.volumeMl) <= MAX_VOLUME_ML)
  /** veio aberto: de 1 ml até o volume do frasco */
  const mlInvalid = (r: Row) => !!perfumeOf(r) && r.opened && !volInvalid(r) && !(Number.isInteger(num(r.contentMl)) && num(r.contentMl) >= 1 && num(r.contentMl) <= num(r.volumeMl))
  const bottles = rows.reduce((s, r) => s + qty(r), 0)
  // o lançamento não pede mais frete; um lote antigo editado mantém o que já tinha (o ADM ajusta em Custos)
  const frete = lot?.freight ?? 0
  const perBottleFreight = bottles ? frete / bottles : 0
  const total = useMemo(() => rows.reduce((s, r) => s + qty(r) * (money(r.unitCost) ?? 0), 0) + frete, [rows, frete])

  const isInitial = suppliers.data?.find((s) => s.id === supplierId)?.name.toLowerCase().includes('inicial')

  const costInvalid = cost && rows.some((r) => r.perfumeId && (money(r.unitCost) == null))
  const volumeInvalid = rows.some(volInvalid)
  const contentInvalid = rows.some(mlInvalid)
  const salvar = () => {
    setTried(true)
    if (costInvalid || volumeInvalid || contentInvalid) return
    const items: LotItemInput[] = rows
      .filter((r) => r.perfumeId)
      .map((r) => {
        const full = num(r.volumeMl)
        const content = r.opened && num(r.contentMl) < full ? num(r.contentMl) : null
        return { perfumeId: r.perfumeId, quantity: qty(r), volumeMl: full, contentMl: content, tester: r.tester, unitCost: cost ? money(r.unitCost) : null }
      })
    const input = {
      supplierId,
      date,
      invoice: lot?.invoice ?? null,
      freight: cost ? (lot?.freight ?? null) : null,
      items,
      costEstimated: cost && (estimated || !!isInitial),
    }
    let savedId = ''
    let pdfFailed = false
    act.run(
      async (r) => {
        savedId = (lot ? await r.updateLot(lot.id, input) : await r.createLot(input)).id
        // a compra já existe: se o anexo falhar, não pode virar erro (salvar de novo duplicaria o lote)
        try {
          if (pdf) await r.attachInvoice(savedId, pdf)
          else if (dropPdf && lot?.invoiceFile) await r.removeInvoice(savedId)
        } catch {
          pdfFailed = true
        }
      },
      () => navigate(`/compras/${savedId}?${lot ? 'editada' : 'nova'}=1${pdfFailed ? '&anexo=falhou' : ''}`, { replace: true }),
    )
  }

  return (
    <div className="rise">
      {lot && (
        <Link to={`/compras/${lot.id}`} className="mb-3 inline-flex min-h-9 items-center gap-1.5 text-caption font-semibold text-muted hover:text-brand">
          <ArrowLeft size={16} /> Lote {lot.code}
        </Link>
      )}
      <PageHeader
        title={lot ? `Editar compra · lote ${lot.code}` : 'Lançar compra'}
      />

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-6">
          <Card className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2">
              <Field label="Fornecedor" error={tried && !supplierId ? 'Escolha o fornecedor' : undefined}>
                {(id) => (
                  <Select id={id} value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
                    <option value="">Escolha da lista</option>
                    {suppliers.data
                      ?.filter((s) => s.active)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                  </Select>
                )}
              </Field>
            </div>
            <Field label="Data da compra">{(id) => <Input id={id} type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} />}</Field>
            {cost && (
              <label className="flex items-center gap-2.5 self-end pb-3 text-caption">
                <input type="checkbox" checked={estimated || !!isInitial} disabled={!!isInitial} onChange={(e) => setEstimated(e.target.checked)} className="size-4 accent-brand" />
                Custo estimado (carga inicial, sem nota)
              </label>
            )}
          </Card>

          <section>
            <SectionTitle>Perfumes da nota</SectionTitle>
            <Card className="p-0">
              <ul className="divide-y divide-line">
                {rows.map((r, i) => (
                  <ItemRow
                    key={r.key}
                    n={i + 1}
                    row={r}
                    brands={brands.data ?? []}
                    perfumes={perfumes.data ?? []}
                    cost={cost}
                    tried={tried}
                    single={rows.length === 1}
                    volInvalid={tried && volInvalid(r)}
                    mlInvalid={mlInvalid(r)}
                    perBottleFreight={perBottleFreight}
                    onChange={(patch) => set(r.key, patch)}
                    onRemove={() => setRows((rs) => (rs.length > 1 ? rs.filter((x) => x.key !== r.key) : [blank()]))}
                    onNewPerfume={() => setNewPerfumeFor(r.key)}
                  />
                ))}
              </ul>
              <div className="border-t border-line p-3">
                <Button variant="ghost" onClick={() => setRows((rs) => [...rs, blank()])}>
                  <Plus size={16} /> Adicionar perfume
                </Button>
              </div>
            </Card>
          </section>

          <section>
            <SectionTitle>Nota fiscal (PDF)</SectionTitle>
            <Card className="space-y-3">
              {pdf ? (
                <PdfRow name={pdf.name} size={pdf.size} meta="será anexado ao salvar" onRemove={() => setPdf(null)}>
                  <PdfButton variant="ghost" label="Trocar" onPick={setPdf} onError={setPdfError} />
                </PdfRow>
              ) : lot?.invoiceFile && !dropPdf ? (
                <PdfRow name={lot.invoiceFile.name} size={lot.invoiceFile.size} meta="já anexado" href={saved.url} onRemove={() => setDropPdf(true)}>
                  <PdfButton variant="ghost" label="Trocar" onPick={setPdf} onError={setPdfError} />
                </PdfRow>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-dashed border-line px-4 py-3">
                  <p className="text-caption text-muted">{dropPdf ? 'O PDF anexado sai ao salvar.' : 'Nenhum PDF anexado.'}</p>
                  <PdfButton label="Anexar PDF" onPick={setPdf} onError={setPdfError} />
                </div>
              )}
              {pdfError && <Notice>{pdfError}</Notice>}
            </Card>
          </section>
        </div>

        <aside className="space-y-4 xl:sticky xl:top-6">
          <Card className="space-y-3">
            <p className="text-micro font-bold uppercase tracking-[0.12em] text-muted">Resumo</p>
            <div className="flex items-baseline justify-between">
              <span className="text-caption">Frascos / etiquetas</span>
              <span className="num text-display text-brand">{int(bottles)}</span>
            </div>
            {cost && (
              <>
                {frete > 0 && (
                  <div className="flex justify-between text-caption">
                    <span className="text-muted">Frete por frasco</span>
                    <span className="num">{brl(perBottleFreight)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-line pt-3 text-body font-bold">
                  <span>Total da compra</span>
                  <span className="num">{brl(total)}</span>
                </div>
              </>
            )}
            {!cost && <Notice tone="brand">O custo fica pendente. O ADM completa os valores depois, na tela do lote.</Notice>}
            {tried && costInvalid && <Notice>Confira os valores: todo perfume precisa de custo.</Notice>}
            {tried && volumeInvalid && <Notice>Informe o volume (ml) de cada perfume, de 1 a {MAX_VOLUME_ML}.</Notice>}
            {tried && contentInvalid && <Notice>Confira os ml do frasco que veio aberto: de 1 ml até o volume do frasco.</Notice>}
            {act.error && <Notice>{act.error}</Notice>}
            <Button block size="lg" disabled={act.busy || !supplierId || bottles === 0} onClick={salvar}>
              {act.busy ? 'Salvando…' : lot ? `Salvar alterações (${int(bottles)} ${bottles === 1 ? 'código' : 'códigos'})` : `Criar lote e ${int(bottles)} ${bottles === 1 ? 'código' : 'códigos'}`}
            </Button>
          </Card>
        </aside>
      </div>

      <Sheet open={newPerfumeFor != null} onClose={() => setNewPerfumeFor(null)} title="Cadastrar perfume">
        {newPerfumeFor != null && (
          <PerfumeForm
            key={newPerfumeFor}
            brandId={rows.find((r) => r.key === newPerfumeFor)?.brandId || undefined}
            onSaved={(p) => {
              set(newPerfumeFor, { brandId: p.brandId, perfumeId: p.id })
              setNewPerfumeFor(null)
            }}
          />
        )}
      </Sheet>
    </div>
  )
}

const fieldLabel = 'mb-1 block text-micro font-bold uppercase tracking-wide text-muted'

/** Uma linha da nota: marca → perfume da marca → quantidade, volume (ml), se veio aberto e custo. */
function ItemRow({
  n,
  row: r,
  brands,
  perfumes,
  cost,
  tried,
  single,
  volInvalid,
  mlInvalid,
  perBottleFreight,
  onChange,
  onRemove,
  onNewPerfume,
}: {
  n: number
  row: Row
  brands: Brand[]
  perfumes: Perfume[]
  cost: boolean
  tried: boolean
  single: boolean
  volInvalid: boolean
  mlInvalid: boolean
  perBottleFreight: number
  onChange: (patch: Partial<Row>) => void
  onRemove: () => void
  onNewPerfume: () => void
}) {
  const current = perfumes.find((p) => p.id === r.perfumeId)
  // ao editar, a marca vem do perfume já escolhido
  const brandId = r.brandId || current?.brandId || ''
  // marca ou perfume desativados continuam visíveis se já estiverem na linha
  const brandList = brands.filter((b) => b.active || b.id === brandId)
  const list = perfumes
    .filter((p) => p.brandId === brandId && (p.active || p.id === r.perfumeId))
    .sort((a, b) => a.name.localeCompare(b.name))
  const unit = money(r.unitCost)
  const base = `item-${r.key}`
  const missing = tried && single

  return (
    <li className="px-4 py-3">
      <div className="mb-2 flex items-center justify-between gap-3">
        <span className="text-micro font-bold uppercase tracking-[0.12em] text-faint">Perfume {n}</span>
        <IconButton label={`Remover perfume ${n}`} onClick={onRemove} className="-my-2 -mr-2 size-9">
          <Trash2 size={16} />
        </IconButton>
      </div>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <div>
          <label htmlFor={`${base}-marca`} className={fieldLabel}>
            Marca
          </label>
          <BrandPicker
            id={`${base}-marca`}
            brands={brandList}
            value={brandId}
            onChange={(bid) => bid !== brandId && onChange({ brandId: bid, perfumeId: '' })}
            invalid={missing && !brandId}
            inputClassName="h-11 text-body"
          />
        </div>
        <div>
          <label htmlFor={`${base}-perfume`} className={fieldLabel}>
            Perfume
          </label>
          <Select
            id={`${base}-perfume`}
            value={r.perfumeId}
            disabled={!brandId}
            onChange={(e) => onChange({ brandId, perfumeId: e.target.value })}
            aria-invalid={missing && !r.perfumeId}
            className={cx('h-11 text-body', missing && !r.perfumeId && 'border-danger')}
          >
            <option value="">{!brandId ? 'Escolha a marca antes' : list.length ? 'Selecionar perfume' : 'Nenhum perfume desta marca'}</option>
            {list.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
          <button type="button" onClick={onNewPerfume} className="mt-1 min-h-6 text-micro font-semibold text-brand hover:underline">
            Não está na lista? Cadastrar perfume
          </button>
        </div>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-[96px_150px_minmax(0,1fr)]">
        <div>
          <label htmlFor={`${base}-qtd`} className={fieldLabel}>
            Qtd.
          </label>
          <Input id={`${base}-qtd`} value={r.quantity} onChange={(e) => onChange({ quantity: e.target.value.replace(/\D/g, '') })} inputMode="numeric" className="h-11 text-center text-body" />
        </div>
        <div>
          <label htmlFor={`${base}-vol`} className={fieldLabel}>
            Volume (ml)
          </label>
          <div className="relative">
            <Input
              id={`${base}-vol`}
              value={r.volumeMl}
              disabled={!current}
              onChange={(e) => onChange({ volumeMl: digits(e.target.value) })}
              inputMode="numeric"
              placeholder="Ex.: 100"
              aria-invalid={volInvalid}
              className={cx('h-11 pr-10 text-body', volInvalid && 'border-danger')}
            />
            <span className="num pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-micro text-faint">ml</span>
          </div>
          <label className={cx('mt-1.5 flex min-h-6 items-center gap-2 text-micro', current ? 'text-muted' : 'text-faint')}>
            <input type="checkbox" checked={r.opened} disabled={!current} onChange={(e) => onChange({ opened: e.target.checked })} className="size-4 accent-brand" />
            veio aberto
          </label>
          <label className={cx('mt-1 flex min-h-6 items-center gap-2 text-micro', current ? 'text-muted' : 'text-faint')}>
            <input type="checkbox" checked={r.tester} disabled={!current} onChange={(e) => onChange({ tester: e.target.checked })} className="size-4 accent-brand" />
            é tester
          </label>
          {r.opened && (
            <div className="mt-1.5">
              <label htmlFor={`${base}-ml`} className="sr-only">
                ml que vieram no frasco
              </label>
              <div className="relative">
                <Input
                  id={`${base}-ml`}
                  value={r.contentMl}
                  onChange={(e) => onChange({ contentMl: digits(e.target.value) })}
                  inputMode="numeric"
                  placeholder="quantos ml vieram"
                  aria-invalid={mlInvalid}
                  className={cx('h-10 pr-10 text-caption', mlInvalid && 'border-danger')}
                />
                <span className="num pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-micro text-faint">ml</span>
              </div>
              {mlInvalid ? <p className="mt-1 text-micro text-danger">De 1 a {r.volumeMl} ml</p> : r.contentMl && <Badge tone="warning" className="mt-1">veio aberto · {r.contentMl} de {r.volumeMl} ml</Badge>}
            </div>
          )}
        </div>
        <div className="col-span-2 sm:col-span-1">
          {cost ? (
            <>
              <label htmlFor={`${base}-custo`} className={fieldLabel}>
                Custo unit. (c/ imposto)
              </label>
              <Input
                id={`${base}-custo`}
                value={r.unitCost}
                onChange={(e) => onChange({ unitCost: e.target.value })}
                inputMode="decimal"
                placeholder="R$ 0,00"
                aria-invalid={tried && !!r.perfumeId && unit == null}
                className={cx('h-11 max-w-[200px] text-body', tried && r.perfumeId && unit == null && 'border-danger')}
              />
              {unit != null && perBottleFreight > 0 && <p className="num mt-1 text-micro text-muted">= {brl(unit + perBottleFreight)} com frete</p>}
            </>
          ) : (
            <p className="text-micro text-muted sm:pt-6">custo: ADM informa</p>
          )}
        </div>
      </div>
    </li>
  )
}
