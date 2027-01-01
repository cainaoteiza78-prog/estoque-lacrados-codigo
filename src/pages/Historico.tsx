import { Download, Search } from 'lucide-react'
import { useState } from 'react'
import { KIND, KindBadge, PosChip } from '../components/status'
import { Button, Card, Empty, Input, PageHeader, Select, Skeleton } from '../components/ui'
import type { MovementKind } from '../data/contract'
import { useQuery } from '../data/repo'
import { exportXlsx } from '../lib/export'
import { daysAgo, fmtDateTime, int, nameVolume, perfumeLabel, today } from '../lib/format'

const PRESETS = [
  { v: '7', label: 'Últimos 7 dias' },
  { v: '30', label: 'Últimos 30 dias' },
  { v: '90', label: 'Últimos 90 dias' },
  { v: 'custom', label: 'Escolher datas' },
]

export function Historico() {
  const [preset, setPreset] = useState('30')
  const [from, setFrom] = useState(daysAgo(30))
  const [to, setTo] = useState(today())
  const [userId, setUserId] = useState('')
  const [kind, setKind] = useState<MovementKind | ''>('')
  const [q, setQ] = useState('')
  const period = preset === 'custom' ? { from, to } : { from: daysAgo(Number(preset) - 1), to: today() }
  const moves = useQuery((r) => r.listMovements({ period, userId: userId || undefined, kind: kind || undefined, q: q || undefined }), [period.from, period.to, userId, kind, q])
  const users = useQuery((r) => r.listMovements({}).then((ms) => [...new Map(ms.map((m) => [m.userId, m.userName])).entries()].sort((a, b) => a[1].localeCompare(b[1]))), [])

  const exportar = () =>
    exportXlsx(`historico-lacrados-${period.from}-a-${period.to}.xlsx`, [
      {
        sheet: 'Movimentações',
        header: ['Data e hora', 'Tipo', 'Frasco', 'Perfume', 'De', 'Para', 'Pessoa', 'Entrou com', 'Motivo', 'Observação'],
        rows: (moves.data ?? []).map((m) => [fmtDateTime(m.at), KIND[m.kind].label, m.bottleCode, perfumeLabel(m.perfume), m.from, m.to, m.userName, m.via === 'cartao' ? 'cartão' : 'senha', m.reason, m.note]),
        widths: [16, 14, 10, 40, 8, 8, 20, 11, 28, 40],
      },
    ])

  return (
    <div className="rise">
      <PageHeader
        title="Histórico"
        action={
          <Button variant="secondary" onClick={exportar} disabled={!moves.data?.length}>
            <Download size={16} /> Exportar planilha
          </Button>
        }
      />
      <Card className="mb-4 flex flex-wrap items-center gap-3 p-3">
        <Select value={preset} onChange={(e) => setPreset(e.target.value)} className="h-11 w-auto text-body" aria-label="Período">
          {PRESETS.map((p) => (
            <option key={p.v} value={p.v}>
              {p.label}
            </option>
          ))}
        </Select>
        {preset === 'custom' && (
          <>
            <Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="h-11 w-auto text-body" aria-label="De" />
            <Input type="date" value={to} min={from} max={today()} onChange={(e) => setTo(e.target.value)} className="h-11 w-auto text-body" aria-label="Até" />
          </>
        )}
        <Select value={userId} onChange={(e) => setUserId(e.target.value)} className="h-11 w-auto min-w-[160px] text-body" aria-label="Pessoa">
          <option value="">Todas as pessoas</option>
          {users.data?.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </Select>
        <Select value={kind} onChange={(e) => setKind(e.target.value as MovementKind | '')} className="h-11 w-auto min-w-[150px] text-body" aria-label="Tipo">
          <option value="">Todos os tipos</option>
          {(Object.keys(KIND) as MovementKind[]).map((k) => (
            <option key={k} value={k}>
              {KIND[k].label}
            </option>
          ))}
        </Select>
        <label className="flex h-11 min-w-[200px] flex-1 items-center gap-2 rounded-md border border-line px-3 focus-within:border-brand">
          <Search size={16} className="text-faint" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Perfume ou código" className="min-w-0 flex-1 bg-transparent text-body outline-none" />
        </label>
      </Card>

      {moves.loading && !moves.data ? (
        <Skeleton className="h-96" />
      ) : !moves.data?.length ? (
        <Empty title="Nenhuma movimentação com esses filtros" />
      ) : (
        <Card className="overflow-x-auto p-0">
          <p className="border-b border-line px-5 py-2.5 text-micro text-muted">{int(moves.data.length)} registros</p>
          <table className="w-full min-w-[880px] text-left text-caption">
            <thead className="border-b border-line bg-surface text-micro font-bold uppercase tracking-wide text-muted">
              <tr>
                <th className="px-5 py-3">Quando</th>
                <th className="px-3 py-3">Tipo</th>
                <th className="px-3 py-3">Frasco</th>
                <th className="px-3 py-3">Onde</th>
                <th className="px-3 py-3">Quem</th>
                <th className="px-3 py-3">Motivo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {moves.data.slice(0, 300).map((m) => (
                <tr key={m.id} className="align-top hover:bg-surface">
                  <td className="num whitespace-nowrap px-5 py-2.5 text-muted">{fmtDateTime(m.at)}</td>
                  <td className="px-3 py-2.5">
                    <KindBadge kind={m.kind} />
                  </td>
                  <td className="max-w-[280px] px-3 py-2.5">
                    <span className="num font-bold text-brand">{m.bottleCode}</span>
                    <span className="block truncate text-micro text-muted">
                      {nameVolume(m.perfume)}
                    </span>
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="flex items-center gap-1 text-micro text-muted">
                      {m.from && <PosChip code={m.from} />}
                      {m.from && m.to && '→'}
                      {m.to && <PosChip code={m.to} />}
                      {!m.from && !m.to && '—'}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5">
                    {m.userName}
                    <span className="block text-micro text-muted">{m.via === 'cartao' ? 'cartão' : 'senha'}</span>
                  </td>
                  <td className="max-w-[260px] px-3 py-2.5 text-micro">
                    {m.reason && <span className="block font-semibold text-ink">{m.reason}</span>}
                    {m.note && <span className="block text-muted">{m.note}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {moves.data.length > 300 && <p className="border-t border-line px-5 py-3 text-micro text-muted">Mostrando os 300 mais recentes. A planilha traz todos.</p>}
        </Card>
      )}
    </div>
  )
}
