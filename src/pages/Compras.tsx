import { Archive, ArchiveRestore, ChevronRight, Pencil, Plus, ShoppingBag, Tag, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { DeleteLotSheet } from '../components/Apagar'
import { Badge, Button, Card, Empty, IconButton, Notice, PageHeader, Segmented, Skeleton } from '../components/ui'
import type { Lot } from '../data/contract'
import { useAction, useQuery, useRepo } from '../data/repo'
import { brl, fmtDate, fmtDateTime, int, plural } from '../lib/format'

export function Compras() {
  const { can } = useRepo()
  const cost = can('ver_custo')
  const navigate = useNavigate()
  const lots = useQuery((r) => r.listLots(), [])
  const deleted = useQuery((r) => r.listDeletedLots(), [])
  const [view, setView] = useState<'lista' | 'arquivadas'>('lista')
  const [del, setDel] = useState<Lot | null>(null)
  const [flash, setFlash] = useState<string | null>(null)
  const arch = useAction()
  const archived = (lots.data ?? []).filter((l) => l.archivedAt)
  const shown = (lots.data ?? []).filter((l) => (view === 'arquivadas' ? l.archivedAt : !l.archivedAt))
  const stop = (e: React.MouseEvent) => e.stopPropagation()

  return (
    <div className="rise">
      <PageHeader
        title="Compras e etiquetas"
        action={
          <div className="flex flex-wrap items-center gap-3">
            <Link to="/etiquetas?avulsa=1" className="inline-flex min-h-9 items-center gap-1.5 text-micro font-semibold text-muted hover:text-brand">
              <Tag size={13} /> Etiqueta avulsa
            </Link>
            <Button onClick={() => navigate('/compras/nova')}>
              <Plus size={16} /> Lançar compra
            </Button>
          </div>
        }
      />
      {flash && (
        <div className="mb-5">
          <Notice tone="success">{flash}</Notice>
        </div>
      )}
      {arch.error && (
        <div className="mb-5">
          <Notice>{arch.error}</Notice>
        </div>
      )}
      {(archived.length > 0 || view === 'arquivadas') && (
        <Segmented
          className="mb-5"
          value={view}
          onChange={setView}
          options={[
            { value: 'lista', label: 'Compras' },
            { value: 'arquivadas', label: `Arquivadas (${archived.length})` },
          ]}
        />
      )}
      {lots.loading && !lots.data ? (
        <Skeleton className="h-80" />
      ) : !shown.length ? (
        <Empty icon={<ShoppingBag size={22} />} title={view === 'arquivadas' ? 'Nenhuma compra arquivada' : 'Nenhuma compra lançada'} />
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[720px] text-left text-caption">
            <thead className="border-b border-line bg-surface text-micro font-bold uppercase tracking-wide text-muted">
              <tr>
                <th className="px-5 py-3">Lote</th>
                <th className="px-3 py-3">Data</th>
                <th className="px-3 py-3">Fornecedor</th>
                <th className="px-3 py-3 text-right">Frascos</th>
                <th className="px-3 py-3">Situação</th>
                <th className="px-3 py-3 text-right">{cost ? 'Custo total' : 'Custo'}</th>
                <th className="w-24" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {shown.map((l) => (
                <tr key={l.id} className="cursor-pointer hover:bg-surface" onClick={() => navigate(`/compras/${l.id}`)}>
                  <td className="px-5 py-3">
                    <Link to={`/compras/${l.id}`} className="num text-body font-extrabold text-brand">
                      {l.code}
                    </Link>
                  </td>
                  <td className="num px-3 py-3">{fmtDate(l.date)}</td>
                  <td className="px-3 py-3">
                    <span className="block font-semibold">{l.supplierName}</span>
                    <span className="text-micro text-muted">{l.invoiceFile ? 'nota em PDF' : l.invoice ? `NF ${l.invoice}` : 'sem PDF da nota'} · por {l.createdByName.split(' ')[0]}</span>
                  </td>
                  <td className="num px-3 py-3 text-right font-bold">{int(l.bottleCount)}</td>
                  <td className="px-3 py-3">
                    {l.status === 'rascunho' ? (
                      <Badge tone="brand">rascunho · etiquetas a imprimir</Badge>
                    ) : l.status === 'finalizada' ? (
                      <Badge tone="success">finalizada</Badge>
                    ) : (
                      <span className="flex flex-col items-start gap-1">
                        <Badge tone="accent">pendente</Badge>
                        <span className="text-micro text-muted">{l.waitingCount ? `${l.waitingCount} a guardar` : 'tudo guardado · falta finalizar'}</span>
                      </span>
                    )}
                  </td>
                  <td className="num px-3 py-3 text-right">
                    {l.costPending ? (
                      <Badge tone="warning">custo pendente</Badge>
                    ) : cost ? (
                      <span className="font-semibold">
                        {l.totalCost != null ? brl(l.totalCost) : '—'}
                        {l.costEstimated && <span className="block text-micro font-normal text-muted">estimado</span>}
                      </span>
                    ) : (
                      <Badge tone="neutral">informado</Badge>
                    )}
                  </td>
                  <td className="pr-3 text-right text-faint" onClick={stop}>
                    <span className="flex items-center justify-end">
                      {l.status === 'rascunho' && (
                        <IconButton label={`Editar compra ${l.code}`} className="text-brand" onClick={() => navigate(`/compras/${l.id}/editar`)}>
                          <Pencil size={16} />
                        </IconButton>
                      )}
                      {l.status !== 'finalizada' ? (
                        <IconButton label={`Apagar compra ${l.code}`} className="hover:text-danger" onClick={() => setDel(l)}>
                          <Trash2 size={16} />
                        </IconButton>
                      ) : l.archivedAt ? (
                        <IconButton
                          label={`Voltar a compra ${l.code} para a lista`}
                          disabled={arch.busy}
                          onClick={() => arch.run((r) => r.setLotArchived(l.id, false), () => setFlash(`Compra ${l.code} de volta à lista.`))}
                        >
                          <ArchiveRestore size={16} />
                        </IconButton>
                      ) : (
                        <IconButton label={`Arquivar compra ${l.code}`} disabled={arch.busy} onClick={() => arch.run((r) => r.setLotArchived(l.id, true), () => setFlash(`Compra ${l.code} arquivada.`))}>
                          <Archive size={16} />
                        </IconButton>
                      )}
                      <ChevronRight size={16} className="ml-1 cursor-pointer" onClick={() => navigate(`/compras/${l.id}`)} />
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {view === 'lista' && !!deleted.data?.length && (
        <details className="mt-8">
          <summary className="inline-flex min-h-9 cursor-pointer items-center text-caption font-semibold text-muted hover:text-brand">Compras apagadas ({deleted.data.length})</summary>
          <Card className="mt-2 p-0">
            <ul className="divide-y divide-line">
              {deleted.data.map((d) => (
                <li key={d.code + d.deletedAt} className="px-5 py-3 text-caption">
                  <p>
                    <span className="num font-bold">Lote {d.code}</span> · {d.supplierName} · {fmtDate(d.date)} · {plural(d.bottleCount, 'frasco', 'frascos')}
                  </p>
                  <p className="text-micro text-muted">
                    Apagada por {d.deletedByName} em {fmtDateTime(d.deletedAt)} (lançada por {d.createdByName})
                  </p>
                  <p className="mt-1 text-ink/80">“{d.reason}”</p>
                </li>
              ))}
            </ul>
          </Card>
        </details>
      )}

      {del && (
        <DeleteLotSheet
          key={del.id}
          lot={del}
          open
          onClose={() => setDel(null)}
          onDeleted={() => {
            setFlash(`Compra ${del.code} apagada.`)
            setDel(null)
          }}
        />
      )}
    </div>
  )
}
