import { Archive, ArchiveRestore, ArrowDownToLine, ArrowLeft, Check, CheckCircle2, Pencil, Printer, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { DeleteLotSheet } from '../components/Apagar'
import { PdfButton, PdfRow, useInvoiceUrl } from '../components/NotaPdf'
import { PrintOne } from '../components/PrintOne'
import { PerfumeName, PosChip, StatusBadge } from '../components/status'
import { Badge, Button, Card, Empty, Field, IconButton, Input, Notice, PageHeader, SectionTitle, Sheet, Skeleton, Stat, cx } from '../components/ui'
import type { Lot } from '../data/contract'
import { useAction, useQuery, useRepo } from '../data/repo'
import { bottleName, brl, fmtDate, fmtDateTime, int, nameVolume, parseMoney, plural } from '../lib/format'

export function CompraDetalhe() {
  const { id = '' } = useParams()
  const [params] = useSearchParams()
  const { can } = useRepo()
  const cost = can('ver_custo')
  const navigate = useNavigate()
  const lot = useQuery((r) => r.getLot(id), [id])
  const bottles = useQuery((r) => r.listLotBottles(id), [id])
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const fin = useAction()
  const arch = useAction()

  if (lot.loading && !lot.data) return <Skeleton className="h-96" />
  const l = lot.data
  if (!l) return <Empty title="Lote não encontrado" />
  const draft = l.status === 'rascunho'
  // finalizada não se apaga nem se edita: só arquiva (o custo pendente ainda pode ser completado)
  const done = l.status === 'finalizada'
  const stored = l.bottleCount - l.waitingCount
  const editar = () => navigate(`/compras/${l.id}/editar`)

  return (
    <div className="rise">
      <Link to="/compras" className="mb-3 inline-flex min-h-9 items-center gap-1.5 text-caption font-semibold text-muted hover:text-brand">
        <ArrowLeft size={16} /> Compras
      </Link>
      <PageHeader
        title={`Lote ${l.code}`}
        subtitle={`${l.supplierName} · ${fmtDate(l.date)}${l.invoiceFile ? ' · nota em PDF' : l.invoice ? ` · NF ${l.invoice}` : ''} · lançado por ${l.createdByName} em ${fmtDateTime(l.createdAt)}`}
        action={
          <div className="flex flex-wrap gap-2">
            {cost && (!done || l.costPending) && (
              <Button variant={l.costPending ? 'accent' : 'secondary'} onClick={() => setEditing(true)}>
                <Pencil size={16} /> {l.costPending ? 'Completar custos' : 'Corrigir custos'}
              </Button>
            )}
            {draft && (
              <Button variant="secondary" onClick={editar}>
                <Pencil size={16} /> Editar compra
              </Button>
            )}
            <Button variant={draft ? 'primary' : 'secondary'} onClick={() => navigate(`/etiquetas?lote=${l.id}`)}>
              <Printer size={16} /> {draft ? `Imprimir ${plural(l.bottleCount, 'etiqueta', 'etiquetas')}` : 'Reimprimir etiquetas'}
            </Button>
            {done ? (
              <Button variant="secondary" disabled={arch.busy} onClick={() => arch.run((r) => r.setLotArchived(l.id, !l.archivedAt))}>
                {l.archivedAt ? <ArchiveRestore size={16} /> : <Archive size={16} />} {l.archivedAt ? 'Voltar para a lista' : 'Arquivar'}
              </Button>
            ) : (
              <Button variant="danger" onClick={() => setDeleting(true)}>
                <Trash2 size={16} /> Apagar compra
              </Button>
            )}
          </div>
        }
      />

      {params.get('nova') && draft && (
        <Banner title={`Lote ${l.code} criado com ${plural(l.bottleCount, 'código', 'códigos')}`}>Confira os itens abaixo. Se algo estiver errado, edite agora: depois de imprimir as etiquetas a compra fica travada.</Banner>
      )}
      {params.get('editada') && draft && <Banner title="Compra atualizada">Os códigos do lote foram refeitos. Confira e imprima as etiquetas.</Banner>}
      {params.get('anexo') === 'falhou' && !l.invoiceFile && (
        <div className="mb-5">
          <Notice>A compra foi salva, mas o PDF da nota não foi anexado. Tente de novo em “Nota fiscal (PDF)”, mais abaixo.</Notice>
        </div>
      )}

      <Etapas lot={l} stored={stored} />

      {l.status === 'pendente' && (
        <Card className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0 flex-1">
            <p className="text-body font-bold">{l.waitingCount ? `Compra pendente: faltam guardar ${plural(l.waitingCount, 'frasco', 'frascos')}` : 'Todos os frascos estão guardados'}</p>
            {fin.error && (
              <div className="mt-2">
                <Notice>{fin.error}</Notice>
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {l.waitingCount > 0 && can('guardar') && (
              <Button variant="secondary" onClick={() => navigate('/guardar')}>
                <ArrowDownToLine size={16} /> Guardar frascos
              </Button>
            )}
            <Button disabled={l.waitingCount > 0 || fin.busy} onClick={() => fin.run((r) => r.finishLot(l.id))}>
              <CheckCircle2 size={16} /> Finalizar compra
            </Button>
          </div>
        </Card>
      )}
      {arch.error && (
        <div className="mb-5">
          <Notice>{arch.error}</Notice>
        </div>
      )}
      {l.status === 'finalizada' && l.closedAt && (
        <div className="mb-5">
          <Notice tone="success">
            Compra finalizada em {fmtDateTime(l.closedAt)}
            {l.closedByName ? ` por ${l.closedByName}` : ''}. Ela não pode mais ser apagada nem editada{l.archivedAt ? `; está arquivada desde ${fmtDateTime(l.archivedAt)}` : ', só arquivada'}.
          </Notice>
        </div>
      )}
      {l.costPending && (
        <div className="mb-5">
          <Notice tone={cost ? 'danger' : 'brand'}>{cost ? 'Custo pendente: este lote foi lançado sem valores. Complete para entrar nos relatórios.' : 'Custo pendente: o ADM vai completar os valores.'}</Notice>
        </div>
      )}

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat tone="brand" label="Frascos" value={int(l.bottleCount)} hint={plural(l.items.length, 'perfume', 'perfumes')} />
        <Stat label="Aguardando guarda" value={int(l.waitingCount)} />
        {cost && <Stat label="Frete da nota" value={l.freight != null ? brl(l.freight) : '—'} hint={l.freight ? `${brl(l.freight / l.bottleCount)} por frasco` : 'embutido ou sem frete'} />}
        {cost && <Stat tone="accent" label="Custo total" value={l.totalCost != null ? brl(l.totalCost) : 'pendente'} hint={l.costEstimated ? 'estimado' : undefined} />}
      </div>

      <SectionTitle
        action={
          draft ? (
            <IconButton label="Editar compra" onClick={editar} className="text-brand">
              <Pencil size={18} />
            </IconButton>
          ) : undefined
        }
      >
        Itens
      </SectionTitle>
      <Card className="mb-6 overflow-x-auto p-0">
        <table className="w-full min-w-[640px] text-left text-caption">
          <thead className="border-b border-line bg-surface text-micro font-bold uppercase tracking-wide text-muted">
            <tr>
              <th className="px-5 py-3">Perfume</th>
              <th className="px-3 py-3 text-right">Qtd.</th>
              <th className="px-3 py-3">Códigos</th>
              {cost && <th className="px-3 py-3 text-right">Unitário</th>}
              {cost && <th className="px-3 py-3 text-right">Custo do frasco</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {l.items.map((it) => (
              <tr key={it.firstCode}>
                <td className="px-5 py-3">
                  <PerfumeName p={it.perfume} />
                  {it.contentMl != null && (
                    <Badge tone="warning" className="mt-1">
                      veio aberto · {it.contentMl} de {it.perfume.volumeMl} ml
                    </Badge>
                  )}
                </td>
                <td className="num px-3 py-3 text-right font-bold">{it.quantity}</td>
                <td className="num px-3 py-3 font-semibold text-brand">{it.quantity > 1 ? `${it.firstCode} a ${it.lastCode.split('-')[1]}` : it.firstCode}</td>
                {cost && <td className="num px-3 py-3 text-right">{it.unitCost != null ? brl(it.unitCost) : '—'}</td>}
                {cost && <td className="num px-3 py-3 text-right font-bold">{it.bottleCost != null ? brl(it.bottleCost) : '—'}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <NotaFiscal lot={l} />

      <SectionTitle>Frascos do lote</SectionTitle>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {bottles.data?.map((b) => (
          <div key={b.code} className="flex items-center gap-3 rounded-md border border-line bg-white px-3 py-2.5">
            <span className="num font-bold text-brand">{b.code}</span>
            <span className="min-w-0 flex-1 truncate text-micro text-muted">{bottleName(b.perfume)}</span>
            {b.positionCode ? <PosChip code={b.positionCode} /> : draft ? <Badge>sem etiqueta</Badge> : <StatusBadge status={b.status} />}
            {!draft && (b.status === 'em_estoque' || b.status === 'aguardando_guarda') && <PrintOne frasco={b.code} className="-my-1 -mr-1" />}
          </div>
        ))}
      </div>

      {cost && (
        <Sheet open={editing} onClose={() => setEditing(false)} title={`Custos do lote ${l.code}`}>
          <CostForm lot={l} onDone={() => setEditing(false)} />
        </Sheet>
      )}
      {!done && <DeleteLotSheet lot={l} open={deleting} onClose={() => setDeleting(false)} onDeleted={() => navigate('/compras', { replace: true })} />}
    </div>
  )
}

/** PDF da nota: anexar, abrir, baixar, trocar ou tirar (em qualquer situação da compra). */
function NotaFiscal({ lot }: { lot: Lot }) {
  const f = lot.invoiceFile
  const { url, error } = useInvoiceUrl(lot.id, f)
  const act = useAction()
  const [pickError, setPickError] = useState<string | null>(null)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const attach = (file: File) => act.run((r) => r.attachInvoice(lot.id, file))
  const locked = lot.status === 'finalizada'
  return (
    <section className="mb-6">
      <SectionTitle>Nota fiscal (PDF)</SectionTitle>
      <Card className="space-y-3">
        {f ? (
          <PdfRow name={f.name} size={f.size} meta={`anexado ${fmtDateTime(f.uploadedAt)} por ${f.uploadedByName}`} href={url} onRemove={locked ? undefined : () => setConfirmRemove(true)}>
            {!locked && <PdfButton variant="ghost" label="Trocar" onPick={attach} onError={setPickError} disabled={act.busy} />}
          </PdfRow>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-dashed border-line px-4 py-3">
            <p className="text-caption text-muted">{lot.invoice ? `NF ${lot.invoice} · sem PDF anexado.` : 'Nenhum PDF anexado.'}</p>
            {!locked && <PdfButton label={act.busy ? 'Enviando…' : 'Anexar PDF'} onPick={attach} onError={setPickError} disabled={act.busy} />}
          </div>
        )}
        {error && <Notice>{error}</Notice>}
        {confirmRemove && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-danger-50 px-4 py-3 text-caption text-danger">
            <span>Tirar o PDF da nota deste lote?</span>
            <span className="flex gap-2">
              <Button size="sm" variant="ghost" onClick={() => setConfirmRemove(false)}>
                Cancelar
              </Button>
              <Button size="sm" variant="danger" disabled={act.busy} onClick={() => act.run((r) => r.removeInvoice(lot.id), () => setConfirmRemove(false))}>
                Tirar o PDF
              </Button>
            </span>
          </div>
        )}
        {(pickError || act.error) && <Notice>{pickError || act.error}</Notice>}
      </Card>
    </section>
  )
}

function Banner({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flash mb-5 flex items-center gap-3 rounded-lg bg-success-50 px-5 py-4 text-success">
      <CheckCircle2 size={24} className="shrink-0" />
      <div>
        <p className="text-body font-bold">{title}</p>
        <p className="text-caption text-ink/75">{children}</p>
      </div>
    </div>
  )
}

/** O caminho da compra: lançar → imprimir → guardar → finalizar. */
function Etapas({ lot, stored }: { lot: Lot; stored: number }) {
  const steps = [
    { label: 'Compra lançada', done: true, hint: lot.labelsPrintedAt ? fmtDateTime(lot.createdAt) : 'ainda dá para editar' },
    { label: 'Etiquetas impressas', done: !!lot.labelsPrintedAt, hint: lot.labelsPrintedAt ? fmtDateTime(lot.labelsPrintedAt) : 'depois disso, sem edição' },
    { label: 'Frascos guardados', done: !!lot.labelsPrintedAt && lot.waitingCount === 0, hint: `${stored} de ${lot.bottleCount}` },
    { label: 'Compra finalizada', done: lot.status === 'finalizada', hint: lot.closedAt ? fmtDateTime(lot.closedAt) : 'só com tudo guardado' },
  ]
  const current = steps.findIndex((s) => !s.done)
  return (
    <ol className="mb-5 grid grid-cols-2 gap-2 lg:grid-cols-4">
      {steps.map((s, i) => (
        <li
          key={s.label}
          className={cx(
            'flex items-center gap-3 rounded-lg px-3.5 py-3 text-caption',
            s.done ? 'bg-brand-50 text-brand' : i === current ? 'bg-white text-ink ring-2 ring-brand' : 'bg-white text-muted ring-1 ring-line',
          )}
        >
          <span className={cx('num grid size-7 shrink-0 place-items-center rounded-full text-micro font-bold', s.done ? 'bg-brand text-white' : i === current ? 'bg-brand-50 text-brand' : 'bg-surface')}>
            {s.done ? <Check size={14} /> : i + 1}
          </span>
          <span className="min-w-0">
            <span className="block font-bold">{s.label}</span>
            <span className="num block truncate text-micro opacity-75">{s.hint}</span>
          </span>
        </li>
      ))}
    </ol>
  )
}

function CostForm({ lot, onDone }: { lot: Lot; onDone: () => void }) {
  const fmt = (n: number | null) => (n == null ? '' : n.toFixed(2).replace('.', ','))
  const [costs, setCosts] = useState(lot.items.map((i) => fmt(i.unitCost)))
  const [freight, setFreight] = useState(fmt(lot.freight))
  const [estimated, setEstimated] = useState(lot.costEstimated)
  const act = useAction()
  const num = (s: string) => parseMoney(s) ?? NaN
  const freightValue = parseMoney(freight)
  const freightOk = !Number.isNaN(freightValue ?? 0)
  const valid = costs.every((c) => !Number.isNaN(num(c))) && freightOk
  const perBottle = freightOk ? (freightValue ?? 0) / lot.bottleCount : 0
  const total = costs.reduce((s, c, i) => s + (Number.isNaN(num(c)) ? 0 : num(c)) * lot.items[i].quantity, 0) + (freightOk ? (freightValue ?? 0) : 0)
  const missing = costs.filter((c) => Number.isNaN(num(c))).length

  return (
    <div className="space-y-5">

      <ul className="divide-y divide-line rounded-md border border-line">
        {lot.items.map((it, i) => {
          const v = num(costs[i])
          return (
            <li key={it.firstCode} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
              <div className="min-w-[180px] flex-1 text-caption">
                <PerfumeName p={it.perfume} />
                <p className="num mt-0.5 text-micro text-muted">
                  {plural(it.quantity, 'frasco', 'frascos')} · {it.quantity > 1 ? `${it.firstCode} a ${it.lastCode.split('-')[1]}` : it.firstCode}
                </p>
              </div>
              <div className="w-36 shrink-0">
                <Input
                  value={costs[i]}
                  onChange={(e) => setCosts((c) => c.map((x, j) => (j === i ? e.target.value : x)))}
                  inputMode="decimal"
                  placeholder="R$ 0,00"
                  className="h-11 text-right text-body"
                  aria-label={`Custo unitário de ${nameVolume(it.perfume)}`}
                />
                <p className="num mt-1 h-4 text-right text-micro text-muted">{!Number.isNaN(v) && perBottle > 0 ? `${brl(v + perBottle)} c/ frete` : ''}</p>
              </div>
            </li>
          )
        })}
      </ul>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Frete da nota" hint={perBottle > 0 ? `${brl(perBottle)} por frasco` : undefined} error={freightOk ? undefined : 'Valor inválido'}>
          {(id) => <Input id={id} value={freight} onChange={(e) => setFreight(e.target.value)} inputMode="decimal" placeholder="0,00" className="h-11 text-body" />}
        </Field>
        <label className="flex items-center gap-2.5 self-center pt-2 text-caption sm:pt-5">
          <input type="checkbox" checked={estimated} onChange={(e) => setEstimated(e.target.checked)} className="size-4 accent-brand" />
          Custo estimado (sem nota)
        </label>
      </div>

      <div className="flex items-baseline justify-between border-t border-line pt-4">
        <span className="text-caption text-muted">Total do lote</span>
        <span className="num text-section">{brl(total)}</span>
      </div>

      {act.error && <Notice>{act.error}</Notice>}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="ghost" onClick={onDone}>
          Cancelar
        </Button>
        <Button
          disabled={!valid || act.busy}
          onClick={() => act.run((r) => r.setLotCosts(lot.id, { unitCosts: costs.map(num), freight: freightValue, costEstimated: estimated }), onDone)}
        >
          {act.busy ? 'Salvando…' : missing ? `Falta${missing === 1 ? '' : 'm'} ${missing} ${missing === 1 ? 'valor' : 'valores'}` : 'Salvar custos'}
        </Button>
      </div>
    </div>
  )
}
