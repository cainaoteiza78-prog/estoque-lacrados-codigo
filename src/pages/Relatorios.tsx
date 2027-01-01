import { useState } from 'react'
import { PerfumeName, PosChip } from '../components/status'
import { Card, Empty, PageHeader, Segmented, SectionTitle, Select, Skeleton, Stat, cx } from '../components/ui'
import { useQuery, useRepo } from '../data/repo'
import { ago, brl, daysAgo, fmtDate, int, today } from '../lib/format'
import { variantKey } from '../data/contract'

export function Relatorios() {
  const { can } = useRepo()
  const cost = can('ver_custo')
  const [days, setDays] = useState<'30' | '90' | '365'>('30')
  const [idleDays, setIdleDays] = useState(30)
  const rep = useQuery((r) => r.getReport({ from: daysAgo(Number(days) - 1), to: today() }, idleDays), [days, idleDays])
  const d = rep.data
  const maxUser = Math.max(1, ...(d?.byUser.map((u) => u.withdrawals + u.moves) ?? []))
  const maxP = Math.max(1, ...(d?.byPerfume.map((p) => p.withdrawals) ?? []))

  return (
    <div className="rise">
      <PageHeader
        title="Relatórios"
        action={
          <Segmented
            value={days}
            onChange={setDays}
            options={[
              { value: '30', label: '30 dias' },
              { value: '90', label: '90 dias' },
              { value: '365', label: '12 meses' },
            ]}
          />
        }
      />
      {!d ? (
        <Skeleton className="h-[480px]" />
      ) : (
        <div className="space-y-6">
          <div className={cx('grid gap-3', cost ? 'grid-cols-2 lg:grid-cols-5' : 'grid-cols-2 lg:grid-cols-4')}>
            {cost && <Stat tone="brand" label="Valor em estoque" value={brl(d.stockValue ?? 0)} hint="agora" />}
            <Stat tone={cost ? 'default' : 'brand'} label="Frascos em estoque" value={int(d.bottlesInStock)} hint={`${int(d.perfumesInStock)} perfumes`} />
            <Stat label="Aguardando guarda" value={int(d.waiting)} />
            <Stat tone="accent" label="Retiradas" value={int(d.withdrawals)} hint="no período" />
            <Stat label="Entradas" value={int(d.entries)} hint="frascos no período" />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <section>
              <SectionTitle>Saídas e guardas por pessoa</SectionTitle>
              <Card className="space-y-3">
                {d.byUser.map((u) => (
                  <div key={u.userId}>
                    <div className="mb-1 flex justify-between text-caption">
                      <span className="font-semibold">{u.name}</span>
                      <span className="num text-muted">
                        {u.withdrawals} retiradas · {u.moves} guardas
                      </span>
                    </div>
                    <div className="flex h-2.5 overflow-hidden rounded-full bg-brand-50">
                      <div className="bg-accent-2" style={{ width: `${(u.withdrawals / maxUser) * 100}%` }} />
                      <div className="bg-brand" style={{ width: `${(u.moves / maxUser) * 100}%` }} />
                    </div>
                  </div>
                ))}
                <p className="flex gap-4 pt-1 text-micro text-muted">
                  <span className="flex items-center gap-1.5">
                    <span className="size-2.5 rounded-full bg-accent-2" /> retiradas
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="size-2.5 rounded-full bg-brand" /> guardas e mudanças
                  </span>
                </p>
              </Card>
            </section>

            <section>
              <SectionTitle>Giro: perfumes que mais saíram</SectionTitle>
              <Card className="p-0">
                {d.byPerfume.length === 0 ? (
                  <p className="px-5 py-8 text-center text-caption text-muted">Nenhuma retirada no período.</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {d.byPerfume.map((p) => (
                      <li key={variantKey(p.perfume)} className="grid grid-cols-[minmax(0,1fr)_120px_64px] items-center gap-3 px-5 py-2.5 text-caption">
                        <PerfumeName p={p.perfume} />
                        <div className="h-2 overflow-hidden rounded-full bg-brand-50">
                          <div className="h-full rounded-full bg-gradient-to-r from-brand to-accent-2" style={{ width: `${(p.withdrawals / maxP) * 100}%` }} />
                        </div>
                        <span className="num text-right">
                          <b>{p.withdrawals}</b>
                          <span className="block text-micro text-muted">resta {p.inStock}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </section>
          </div>

          <section>
            <SectionTitle
              action={
                <Select value={idleDays} onChange={(e) => setIdleDays(Number(e.target.value))} className="h-10 w-auto text-caption" aria-label="Dias parado">
                  {[15, 30, 60, 90].map((n) => (
                    <option key={n} value={n}>
                      Parados há mais de {n} dias
                    </option>
                  ))}
                </Select>
              }
            >
              Frascos parados
            </SectionTitle>
            {d.idle.length === 0 ? (
              <Empty title={`Nenhum frasco parado há mais de ${d.idleDays} dias`} />
            ) : (
              <Card className="overflow-x-auto p-0">
                <table className="w-full min-w-[640px] text-left text-caption">
                  <thead className="border-b border-line bg-surface text-micro font-bold uppercase tracking-wide text-muted">
                    <tr>
                      <th className="px-5 py-2.5">Frasco</th>
                      <th className="px-3 py-2.5">Perfume</th>
                      <th className="px-3 py-2.5">Onde</th>
                      <th className="px-3 py-2.5">Última movimentação</th>
                      {cost && <th className="px-3 py-2.5 text-right">Custo</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {d.idle.slice(0, 40).map((b) => (
                      <tr key={b.code}>
                        <td className="px-5 py-2">
                          <span className="num font-bold text-brand">{b.code}</span>
                        </td>
                        <td className="max-w-[300px] px-3 py-2">
                          <PerfumeName p={b.perfume} sub={false} />
                        </td>
                        <td className="px-3 py-2">{b.positionCode && <PosChip code={b.positionCode} />}</td>
                        <td className="px-3 py-2 text-muted">{ago(b.updatedAt)}</td>
                        {cost && <td className="num px-3 py-2 text-right">{b.cost != null ? brl(b.cost) : '—'}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {d.idle.length > 40 && <p className="border-t border-line px-5 py-2.5 text-micro text-muted">+{d.idle.length - 40} frascos</p>}
              </Card>
            )}
          </section>

          <section>
            <SectionTitle>Lotes: quanto de cada compra ainda está no estoque</SectionTitle>
            <Card className="overflow-x-auto p-0">
              <table className="w-full min-w-[600px] text-left text-caption">
                <thead className="border-b border-line bg-surface text-micro font-bold uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-5 py-2.5">Lote</th>
                    <th className="px-3 py-2.5">Fornecedor</th>
                    <th className="px-3 py-2.5">Data</th>
                    <th className="px-3 py-2.5">Restam</th>
                    {cost && <th className="px-3 py-2.5 text-right">Custo do lote</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {d.byLot.map((l) => (
                    <tr key={l.lotCode}>
                      <td className="num px-5 py-2.5 font-bold text-brand">{l.lotCode}</td>
                      <td className="px-3 py-2.5">{l.supplierName}</td>
                      <td className="num px-3 py-2.5">{fmtDate(l.date)}</td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <div className="h-2 w-28 overflow-hidden rounded-full bg-brand-50">
                            <div className="h-full rounded-full bg-brand" style={{ width: `${(l.left / Math.max(1, l.bottles)) * 100}%` }} />
                          </div>
                          <span className="num text-micro text-muted">
                            {l.left}/{l.bottles}
                          </span>
                        </div>
                      </td>
                      {cost && <td className="num px-3 py-2.5 text-right">{l.totalCost != null ? brl(l.totalCost) : 'pendente'}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          </section>
        </div>
      )}
    </div>
  )
}
