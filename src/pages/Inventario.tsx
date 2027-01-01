import { ArrowLeft, CheckCircle2, CircleHelp, PackageSearch, PackageX, Pencil, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { ScanFeedback, ScanInput, feedback, type FeedbackMsg } from '../components/scan'
import { ShelfMap } from '../components/ShelfMap'
import { PerfumeName, PosChip, StatusBadge } from '../components/status'
import { Badge, Button, Card, Field, IconButton, Input, Notice, PageHeader, SectionTitle, Skeleton, cx } from '../components/ui'
import type { AdjustmentInput, Bottle, InventoryCheck } from '../data/contract'
import { useAction, useQuery, useRepo } from '../data/repo'
import { classify } from '../lib/codes'
import { nameVolume, plural } from '../lib/format'
import { useOnScan } from '../lib/scanner'
import { beep } from '../lib/sound'

/** frasco contado · `bottle`: undefined = consultando, null = código que não existe */
interface Counted {
  code: string
  bottle: Bottle | null | undefined
}

export function Inventario() {
  const { repo, can } = useRepo()
  const [params, setParams] = useSearchParams()
  const rawPos = params.get('pos')
  const map = useQuery((r) => r.getMap(), [])
  const codes = map.data?.map((c) => c.position.code) ?? []
  // posição inexistente no endereço volta para a escolha
  const pos = rawPos && (!map.data || codes.includes(rawPos)) ? rawPos : null
  const [scanned, setScanned] = useState<Counted[]>([])
  const scannedRef = useRef(scanned)
  scannedRef.current = scanned
  const [msg, setMsg] = useState<FeedbackMsg | null>(null)
  const [check, setCheck] = useState<InventoryCheck | null>(null)
  const [pick, setPick] = useState<Record<string, boolean>>({})
  const [reason, setReason] = useState('')
  const [applied, setApplied] = useState<number | null>(null)
  const act = useAction()
  const expected = map.data?.find((c) => c.position.code === pos)?.bottles.length ?? 0

  const start = (code: string | null) => {
    if (code) params.set('pos', code)
    else params.delete('pos')
    setParams(params, { replace: true })
  }
  useEffect(() => {
    setScanned([])
    setCheck(null)
    setMsg(null)
    setPick({})
    setReason('')
    setApplied(null)
  }, [pos])

  useOnScan((raw) => {
    const s = classify(raw, codes)
    if (!pos) {
      if (s.kind === 'posicao' && codes.includes(s.code)) {
        beep.ok()
        return start(s.code)
      }
      beep.error()
      return setMsg(feedback('error', 'Primeiro bipe (ou clique) a posição que vai conferir'))
    }
    if (check) return
    if (s.kind === 'frasco') {
      if (scanned.some((c) => c.code === s.code)) {
        beep.error()
        const b = scanned.find((c) => c.code === s.code)?.bottle
        return setMsg(feedback('info', `${b ? nameVolume(b.perfume) : s.code} já foi contado`, b ? s.code : undefined))
      }
      beep.ok()
      setScanned((x) => [{ code: s.code, bottle: undefined }, ...x])
      contar(s.code)
    } else if (s.kind === 'posicao') {
      beep.error()
      setMsg(feedback('error', `Você está conferindo ${pos}`, 'Para trocar de posição, termine esta ou clique em “Outra posição”.'))
    } else {
      beep.error()
      setMsg(feedback('error', `Não reconheci "${s.raw}"`))
    }
  })

  // busca o perfume do frasco bipado (a contagem mostra o nome, não só o código)
  const contar = async (code: string) => {
    let b: Bottle | null = null
    try {
      b = (await repo.getBottle(code))?.bottle ?? null
    } catch (e) {
      setScanned((x) => x.map((c) => (c.code === code ? { ...c, bottle: null } : c)))
      setMsg(feedback('error', 'Não deu para consultar o frasco', e instanceof Error ? e.message : String(e)))
      return
    }
    setScanned((x) => x.map((c) => (c.code === code ? { ...c, bottle: b } : c)))
    if (!b) return setMsg(feedback('error', `${code} não existe no sistema`, 'Separe este frasco. Se foi engano, tire da contagem.'))
    const w = where(b, pos!)
    setMsg(feedback('ok', nameVolume(b.perfume), `${b.perfume.brand} · ${code}${w !== 'aqui' ? ` · ${w}` : ''}`))
  }
  const tirar = (code: string) => {
    setScanned((x) => x.filter((c) => c.code !== code))
    setMsg(feedback('info', `${code} saiu da contagem`))
  }
  /** volta da comparação para a contagem, sem perder o que já foi bipado */
  const editarContagem = () => {
    setCheck(null)
    act.setError(null)
    setMsg(null)
  }

  const conferir = async () => {
    const counted = scanned.map((x) => x.code)
    let c: InventoryCheck
    try {
      c = await repo.checkPosition(
        pos!,
        counted,
      )
    } catch (e) {
      beep.error()
      return setMsg(feedback('error', 'Não deu para comparar', e instanceof Error ? e.message : String(e)))
    }
    if (counted.length !== scannedRef.current.length || counted.some((code) => !scannedRef.current.some((x) => x.code === code))) {
      return setMsg(feedback('info', 'A contagem mudou. Compare de novo.'))
    }
    setCheck(c)
    const p: Record<string, boolean> = {}
    // frasco retirado não volta pelo inventário: precisa da devolução (motivo + observação)
    ;[...c.missing, ...c.extra].filter((b) => b.status !== 'retirado').forEach((b) => (p[b.code] = true))
    setPick(p)
    if (!c.missing.length && !c.extra.length && !c.unknown.length) beep.done()
    else beep.error()
  }

  const aprovar = () => {
    if (!check) return
    const adj: AdjustmentInput[] = [
      ...check.missing.filter((b) => pick[b.code]).map((b) => ({ code: b.code, action: 'extraviado' as const })),
      ...check.extra.filter((b) => pick[b.code]).map((b) => ({ code: b.code, action: 'trazer_para_ca' as const })),
    ]
    act.run(
      (r) => r.applyAdjustments(pos!, adj, reason),
      () => {
        beep.done()
        setApplied(adj.length)
      },
    )
  }

  if (!pos)
    return (
      <div className="rise">
        <PageHeader title="Inventário" />
        <ScanFeedback msg={msg} />
        <Card className="mt-4 p-4">{map.data ? <ShelfMap contents={map.data} onSelect={start} /> : <Skeleton className="h-96" />}</Card>
      </div>
    )

  const selected = (list: Bottle[]) => list.filter((b) => pick[b.code]).length

  return (
    <div className="rise">
      <button onClick={() => start(null)} className="mb-3 inline-flex min-h-9 items-center gap-1.5 text-caption font-semibold text-muted hover:text-brand">
        <ArrowLeft size={16} /> Outra posição
      </button>
      <PageHeader title={`Conferindo ${pos}`} />

      {!check ? (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
          <div className="space-y-4">
            <ScanInput placeholder={`Bipe cada frasco que está em ${pos}`} />
            <ScanFeedback msg={msg} />
            <Card className="p-0">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-line px-5 py-3">
                <p className="text-section">
                  Contados <span className="num text-muted">· {scanned.length}</span>
                </p>
              </div>
              {scanned.length ? (
                <ul className="max-h-[420px] divide-y divide-line overflow-y-auto">
                  {scanned.map((c) => (
                    <li key={c.code} className="flash flex items-center gap-3 py-2 pl-5 pr-2">
                      <span className="min-w-0 flex-1 text-caption">
                        {c.bottle === undefined ? (
                          <span className="text-muted">consultando…</span>
                        ) : c.bottle === null ? (
                          <span className="font-semibold text-danger">Código não cadastrado</span>
                        ) : (
                          <PerfumeName p={c.bottle.perfume} />
                        )}
                      </span>
                      <span className="num w-[64px] shrink-0 text-right text-micro font-semibold text-muted">{c.code}</span>
                      <span className="hidden w-[150px] shrink-0 sm:block">{c.bottle && <Onde b={c.bottle} pos={pos} />}</span>
                      <IconButton label={`Tirar ${c.code} da contagem`} onClick={() => tirar(c.code)}>
                        <X size={16} />
                      </IconButton>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-5 py-8 text-center text-caption text-muted">Nenhum frasco contado.</p>
              )}
            </Card>
          </div>
          <Card className="space-y-4 xl:sticky xl:top-6">
            <div className="flex items-end justify-between">
              <div>
                <p className="text-micro text-muted">Contados</p>
                <p className="num text-display text-brand">{scanned.length}</p>
              </div>
              <div className="text-right">
                <p className="text-micro text-muted">Esperados</p>
                <p className="num text-display text-faint">{expected}</p>
              </div>
            </div>
            <Button block size="lg" onClick={conferir} disabled={scanned.some((c) => c.bottle === undefined)}>
              {scanned.length ? 'Terminei, comparar' : `${pos} está vazia, comparar`}
            </Button>
          </Card>
        </div>
      ) : applied != null ? (
        <Card className="flash flex flex-col items-center py-10 text-center">
          <CheckCircle2 size={40} className="text-success" />
          <p className="mt-3 text-title">{applied ? `${plural(applied, 'ajuste aprovado', 'ajustes aprovados')}` : 'Nada para ajustar'}</p>
          <Button className="mt-5" onClick={() => start(null)}>
            Conferir outra posição
          </Button>
        </Card>
      ) : (
        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <Summary icon={<CheckCircle2 />} tone="success" label="Conferem" n={check.ok.length} />
            <Summary icon={<PackageX />} tone="danger" label="Faltando aqui" n={check.missing.length} />
            <Summary icon={<PackageSearch />} tone="warning" label="Sobrando aqui" n={check.extra.length + check.unknown.length} />
          </div>

          {!check.missing.length && !check.extra.length && !check.unknown.length && (
            <Card className="flex flex-wrap items-center justify-between gap-3 bg-success-50">
              <p className="text-caption font-semibold text-success">Tudo certo: a posição {pos} bate com o sistema.</p>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" onClick={editarContagem}>
                  <Pencil size={16} /> Editar contagem
                </Button>
                <Button onClick={() => setApplied(0)}>Confirmar {pos}</Button>
              </div>
            </Card>
          )}
          {check.ok.length > 0 && (
            <details className="rounded-lg border border-line bg-white shadow-soft">
              <summary className="cursor-pointer px-5 py-3 text-caption font-semibold text-ink">
                {plural(check.ok.length, 'frasco confere', 'frascos conferem')} com o sistema · ver lista
              </summary>
              <ul className="divide-y divide-line border-t border-line">
                {check.ok.map((b) => (
                  <li key={b.code} className="flex items-center gap-4 px-5 py-2">
                    <span className="min-w-0 flex-1 text-caption">
                      <PerfumeName p={b.perfume} />
                    </span>
                    <span className="num text-micro font-semibold text-muted">{b.code}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}

          {check.missing.length > 0 && (
            <DiffList
              title="Faltando: o sistema diz que estão aqui, mas não foram bipados"
              list={check.missing}
              pick={pick}
              setPick={setPick}
              right={(b) => <StatusBadge status={b.status} />}
            />
          )}
          {check.extra.length > 0 && (
            <DiffList
              title="Sobrando: foram bipados aqui, mas o sistema diz outra coisa"
              list={check.extra}
              pick={pick}
              setPick={setPick}
              right={(b) =>
                b.positionCode ? (
                  <span className="flex items-center gap-1.5 text-micro text-muted">
                    constava em <PosChip code={b.positionCode} />
                  </span>
                ) : b.status === 'retirado' && can('devolver') ? (
                  <Link to={`/devolver?c=${b.code}`} className="text-micro font-bold text-brand hover:underline">
                    Retirado · registrar devolução
                  </Link>
                ) : (
                  <StatusBadge status={b.status} />
                )
              }
            />
          )}
          {check.unknown.length > 0 && (
            <Card className="flex items-start gap-3 bg-surface">
              <CircleHelp className="mt-0.5 shrink-0 text-muted" size={20} />
              <p className="text-caption">
                Códigos que não existem no sistema: <b className="num">{check.unknown.join(', ')}</b>.
              </p>
            </Card>
          )}

          {(check.missing.length > 0 || check.extra.length > 0) && (
            <Card className="space-y-3">
              <Field label="Motivo do ajuste (obrigatório)">
                {(id) => <Input id={id} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={`Ex.: Inventário da ${pos} em ${new Date().toLocaleDateString('pt-BR')}`} />}
              </Field>
              {act.error && <Notice>{act.error}</Notice>}
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="ghost" onClick={editarContagem}>
                  <Pencil size={16} /> Editar contagem
                </Button>
                <Button size="lg" disabled={act.busy || reason.trim().length < 5 || selected([...check.missing, ...check.extra]) === 0} onClick={aprovar}>
                  Aprovar {plural(selected([...check.missing, ...check.extra]), 'ajuste', 'ajustes')}
                </Button>
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  )
}

function Summary({ icon, label, n, tone }: { icon: React.ReactNode; label: string; n: number; tone: 'success' | 'danger' | 'warning' }) {
  return (
    <Card className={cx('flex items-center gap-4', n > 0 && tone === 'danger' && 'ring-1 ring-danger/30', n > 0 && tone === 'warning' && 'ring-1 ring-warning/30')}>
      <span className={cx('grid size-11 place-items-center rounded-full', tone === 'success' && 'bg-success-50 text-success', tone === 'danger' && 'bg-danger-50 text-danger', tone === 'warning' && 'bg-warning-50 text-warning')}>{icon}</span>
      <div>
        <p className="num text-title">{n}</p>
        <p className="text-micro text-muted">{label}</p>
      </div>
    </Card>
  )
}

function DiffList({
  title,
  list,
  pick,
  setPick,
  right,
}: {
  title: string
  list: Bottle[]
  pick: Record<string, boolean>
  setPick: React.Dispatch<React.SetStateAction<Record<string, boolean>>>
  right: (b: Bottle) => React.ReactNode
}) {
  return (
    <section>
      <SectionTitle>{title}</SectionTitle>
      <Card className="p-0">
        <ul className="divide-y divide-line">
          {list.map((b) => (
            <li key={b.code}>
              <label className="flex cursor-pointer items-center gap-4 px-5 py-2.5 hover:bg-surface">
                <input
                  type="checkbox"
                  checked={!!pick[b.code]}
                  disabled={b.status === 'retirado'}
                  title={b.status === 'retirado' ? 'Retirado: use Devolver ao estoque' : undefined}
                  onChange={(e) => setPick((p) => ({ ...p, [b.code]: e.target.checked }))}
                  className="size-4 accent-brand disabled:opacity-40"
                />
                <span className="min-w-0 flex-1 text-caption">
                  <PerfumeName p={b.perfume} />
                </span>
                <span className="num w-[64px] shrink-0 text-right text-micro font-semibold text-muted">{b.code}</span>
                {right(b)}
                {b.opened && <Badge tone="warning">já aberto</Badge>}
              </label>
            </li>
          ))}
        </ul>
      </Card>
    </section>
  )
}

/** onde o sistema diz que o frasco está, em relação à posição conferida */
function where(b: Bottle, pos: string) {
  if (b.status === 'em_estoque') return b.positionCode === pos ? 'aqui' : `consta em ${b.positionCode}`
  if (b.status === 'aguardando_guarda') return 'ainda não guardado'
  return b.status === 'retirado' ? 'consta como retirado' : 'consta como extraviado'
}

function Onde({ b, pos }: { b: Bottle; pos: string }) {
  const w = where(b, pos)
  return <Badge tone={w === 'aqui' ? 'success' : 'warning'}>{w === 'aqui' ? 'é daqui' : w}</Badge>
}
