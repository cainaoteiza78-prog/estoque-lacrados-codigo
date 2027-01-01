import { ArrowDownToLine, ArrowRight, PackageMinus, PackageOpen, Printer, SearchX, Undo2 } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router'
import { Barcode } from '../components/Barcode'
import { KIND, PosChip, StatusBadge, TesterTag } from '../components/status'
import { Badge, Button, Card, Empty, SectionTitle, Skeleton, cx } from '../components/ui'
import { useQuery, useRepo } from '../data/repo'
import { brl, fmtDate, fmtDateTime } from '../lib/format'
import { variantKey } from '../data/contract'

export function Frasco() {
  const { code = '' } = useParams()
  const { can } = useRepo()
  const navigate = useNavigate()
  const q = useQuery((r) => r.getBottle(code), [code])

  if (q.loading && !q.data) return <Skeleton className="h-96" />
  if (!q.data)
    return (
      <Empty icon={<SearchX size={22} />} title={`Código ${code} não encontrado`}>
        Confira se a etiqueta é deste sistema.
      </Empty>
    )
  const { bottle: b, history, supplierName, invoice } = q.data
  const inStock = b.status === 'em_estoque' || b.status === 'aguardando_guarda'

  return (
    <div className="rise">
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-6">
          <Card className="overflow-hidden p-0">
            <div className="shelf-frame flex flex-wrap items-end justify-between gap-4 px-6 py-6 text-white">
              <div className="min-w-0">
                <p className="text-micro font-bold uppercase tracking-[0.16em] text-accent">{b.perfume.brand}</p>
                <h1 className="mt-1 text-[1.75rem] font-extrabold leading-tight tracking-tight">
                  {b.perfume.name}
                  <TesterTag p={b.perfume} className="text-white/80" />
                </h1>
                <p className="num mt-1 text-body text-white/75">
                  {b.contentMl != null ? `${b.contentMl} de ${b.perfume.volumeMl} ml · chegou aberto` : `${b.perfume.volumeMl} ml · lacrado`}
                </p>
              </div>
              <div className="rounded-md bg-white px-3 pb-1.5 pt-2.5 text-center text-ink">
                <Barcode value={b.code} height={38} module={2} className="h-[38px] w-auto" />
                <p className="num mt-1 text-caption font-bold tracking-widest">{b.code}</p>
              </div>
            </div>
            <dl className="grid grid-cols-2 divide-line sm:grid-cols-4 sm:divide-x">
              <Info label="Situação">
                <StatusBadge status={b.status} />
                {b.opened && (
                  <Badge tone="warning" className="mt-1">
                    <PackageOpen size={12} /> já aberto
                  </Badge>
                )}
              </Info>
              <Info label="Onde está">{b.positionCode ? <PosChip code={b.positionCode} onClick={() => navigate(`/estoque?pos=${b.positionCode}&mapaPerfume=${encodeURIComponent(variantKey(b.perfume))}`)} /> : <span className="text-muted">—</span>}</Info>
              <Info label="Lote">
                {can('compras') ? (
                  <Link to={`/compras/${b.lotId}`} className="num font-bold text-brand hover:underline">
                    {b.lotCode}
                  </Link>
                ) : (
                  <span className="num font-bold">{b.lotCode}</span>
                )}
                <span className="block text-micro text-muted">entrou {fmtDate(b.enteredAt)}</span>
              </Info>
              {can('ver_custo') ? (
                <Info label="Custo do frasco">
                  <span className="num text-body font-bold">{b.cost != null ? brl(b.cost) : 'pendente'}</span>
                  {b.costEstimated && <span className="block text-micro text-muted">estimado</span>}
                </Info>
              ) : (
                <Info label="Fornecedor">
                  <span className="text-caption">{supplierName}</span>
                </Info>
              )}
            </dl>
            {can('ver_custo') && (
              <p className="border-t border-line px-6 py-2.5 text-micro text-muted">
                Fornecedor: <b className="text-ink">{supplierName}</b>
                {invoice && (
                  <>
                    {' '}
                    · NF <b className="num text-ink">{invoice}</b>
                  </>
                )}
              </p>
            )}
          </Card>

          <section>
            <SectionTitle>Linha do tempo</SectionTitle>
            <Card>
              <ol className="relative ml-2 border-l-2 border-line">
                {history.map((m) => (
                  <li key={m.id} className="relative pb-5 pl-6 last:pb-0">
                    <span className={cx('absolute -left-[7px] top-1.5 size-3 rounded-full ring-4 ring-white', dot[KIND[m.kind].tone])} />
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="text-caption font-bold">{KIND[m.kind].label}</span>
                      {(m.from || m.to) && (
                        <span className="flex items-center gap-1.5">
                          {m.from && <PosChip code={m.from} />}
                          {m.from && m.to && <ArrowRight size={14} className="text-faint" />}
                          {m.to && <PosChip code={m.to} />}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-micro text-muted">
                      <span className="num">{fmtDateTime(m.at)}</span> · {m.userName} · {m.via === 'cartao' ? 'cartão' : 'senha'}
                    </p>
                    {(m.reason || m.note) && (
                      <div className="mt-2 rounded-md bg-surface px-3 py-2 text-caption">
                        {m.reason && <p className="font-semibold">{m.reason}</p>}
                        {m.note && <p className="text-muted">{m.note}</p>}
                      </div>
                    )}
                  </li>
                ))}
              </ol>
            </Card>
          </section>
        </div>

        <aside className="space-y-3 lg:sticky lg:top-6">
          <SectionTitle>O que fazer com ele</SectionTitle>
          {/* mover de lugar só pela tela Guardar e mover (bipa o frasco e a posição nova) */}
          {b.status === 'aguardando_guarda' && can('guardar') && (
            <Button block size="lg" onClick={() => navigate(`/guardar?c=${b.code}`)}>
              <ArrowDownToLine size={18} /> Guardar agora
            </Button>
          )}
          {inStock && can('retirar') && (
            <Button block size="lg" variant="accent" onClick={() => navigate(`/retirar?c=${b.code}`)}>
              <PackageMinus size={18} /> Retirar
            </Button>
          )}
          {b.status === 'retirado' &&
            (can('devolver') ? (
              <Button block size="lg" variant="secondary" onClick={() => navigate(`/devolver?c=${b.code}`)}>
                <Undo2 size={18} /> Devolver ao estoque
              </Button>
            ) : (
              <Card className="bg-surface text-caption text-muted">Este frasco já saiu. Só o gestor de estoque pode registrar a volta dele.</Card>
            ))}
          {inStock && q.data.lotStatus !== 'rascunho' && can('compras') && (
            <Link to={`/etiquetas?frasco=${b.code}`} className="inline-flex min-h-9 items-center gap-1.5 text-micro font-semibold text-muted hover:text-brand">
              <Printer size={13} /> Reimprimir a etiqueta deste frasco
            </Link>
          )}
          {b.status === 'extraviado' && <Card className="bg-danger-50 text-caption text-danger">Marcado como extraviado no inventário. Se reaparecer, confira a posição onde ele está no Inventário.</Card>}
        </aside>
      </div>
    </div>
  )
}

const dot: Record<string, string> = {
  brand: 'bg-brand',
  success: 'bg-success',
  warning: 'bg-warning',
  accent: 'bg-accent-2',
  danger: 'bg-danger',
  neutral: 'bg-faint',
}

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="border-t border-line px-6 py-4 sm:border-t-0">
      <dt className="mb-1.5 text-micro font-bold uppercase tracking-wide text-muted">{label}</dt>
      <dd className="flex flex-col items-start">{children}</dd>
    </div>
  )
}
