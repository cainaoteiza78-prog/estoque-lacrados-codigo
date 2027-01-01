import { CheckCircle2, MapPin, Undo2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { ScanFeedback, ScanInput, feedback, type FeedbackMsg } from '../components/scan'
import { PerfumeName } from '../components/status'
import { Button, Card, Field, Notice, PageHeader, SectionTitle, Select, Textarea, cx } from '../components/ui'
import { RETURN_REASONS, type Bottle, type Movement, type ReturnInput } from '../data/contract'
import { useAction, useQuery, useRepo } from '../data/repo'
import { classify } from '../lib/codes'
import { ago, bottleName, fmtDateTime, nameVolume } from '../lib/format'
import { freeAt, suggestPosition } from '../lib/lugar'
import { useOnScan } from '../lib/scanner'
import { beep } from '../lib/sound'

export function Devolver() {
  const { repo, can } = useRepo()
  const [params] = useSearchParams()
  const [bottle, setBottle] = useState<Bottle | null>(null)
  const [lastOut, setLastOut] = useState<Movement | null>(null)
  const [msg, setMsg] = useState<FeedbackMsg | null>(null)
  const [reason, setReason] = useState<ReturnInput['reason']>('retirado por engano')
  const [note, setNote] = useState('')
  const [opened, setOpened] = useState(false)
  const [done, setDone] = useState<{ code: string; name: string; to: string; kept: boolean } | null>(null)
  const act = useAction()
  const map = useQuery((r) => r.getMap(), [])
  // para onde o frasco volta: a posição de onde saiu, se ainda couber lá; senão a mais vazia do mesmo tipo
  const origem = lastOut?.from ?? null
  const sugestao = bottle && map.data ? suggestPosition(map.data, origem) : null
  const [troca, setTroca] = useState<string | null>(null)
  const destino = troca ?? sugestao?.code ?? null
  const livres = (map.data ?? []).filter((c) => c.position.active && freeAt(c) > 0)
  // saídas recentes de frascos que continuam fora (precisa ver o histórico)
  const recent = useQuery(async (r) => {
    if (!can('historico')) return []
    const ms = await r.listMovements({ kind: 'retirada' })
    const out: Movement[] = []
    for (const m of ms) {
      if (out.length >= 8) break
      if (out.some((x) => x.bottleCode === m.bottleCode)) continue
      const d = await r.getBottle(m.bottleCode)
      if (d?.bottle.status === 'retirado') out.push(m)
    }
    return out
  }, [done])

  const load = async (code: string) => {
    if (bottle && note.trim() && bottle.code !== code) {
      beep.error()
      return setMsg(feedback('error', `Termine ou cancele a devolução de ${bottle.code} antes`, 'A observação já digitada não foi apagada.'))
    }
    setDone(null)
    let d
    try {
      d = await repo.getBottle(code)
    } catch (e) {
      beep.error()
      return setMsg(feedback('error', 'Não deu para ler o frasco', e instanceof Error ? e.message : String(e)))
    }
    if (!d) {
      beep.error()
      return setMsg(feedback('error', `Código ${code} não encontrado`))
    }
    if (d.bottle.status !== 'retirado') {
      beep.error()
      setBottle(null)
      return setMsg(feedback('error', `${code} não está retirado`, 'Só dá para devolver um frasco que saiu do estoque.'))
    }
    beep.ok()
    setMsg(null)
    setBottle(d.bottle)
    setLastOut(d.history.find((m) => m.kind === 'retirada') ?? null)
    setOpened(d.bottle.opened)
    setNote('')
    setReason('retirado por engano')
    setTroca(null)
    act.setError(null)
  }

  useOnScan((raw) => {
    const s = classify(raw)
    if (s.kind === 'frasco') load(s.code)
    else {
      beep.error()
      setMsg(feedback('error', 'Bipe a etiqueta do frasco que está voltando'))
    }
  })

  const pre = params.get('c')
  useEffect(() => {
    if (pre) load(pre)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pre])

  const salvar = () =>
    act.run(
      (r) => r.returnBottle({ code: bottle!.code, reason, note, opened: opened || reason === 'frasco aberto que volta', positionCode: destino! }),
      () => {
        beep.done()
        setDone({ code: bottle!.code, name: nameVolume(bottle!.perfume), to: destino!, kept: destino === origem })
        setBottle(null)
      },
    )

  const outs = recent.data ?? []

  return (
    <div className="rise">
      <PageHeader title="Devolver ao estoque" />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          <ScanInput placeholder="Bipe o frasco que está voltando" sticky={!bottle} />
          <ScanFeedback msg={msg} />

          {done && (
            <Card className="flash flex items-start gap-4 bg-success-50">
              <CheckCircle2 size={28} className="mt-0.5 shrink-0 text-success" />
              <div>
                <p className="text-section text-success">
                  {done.name} voltou para <span className="num">{done.to}</span>
                </p>
                <p className="text-caption text-muted">
                  {done.code} · {done.kept ? 'mesma posição de onde saiu.' : 'a posição de origem estava sem espaço.'}
                </p>
              </div>
            </Card>
          )}

          {bottle && (
            <Card className="flash space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-4">
                  <span className="num text-title text-brand">{bottle.code}</span>
                  <span className="text-caption">
                    <PerfumeName p={bottle.perfume} />
                  </span>
                </div>
                {lastOut && (
                  <p className="text-micro text-muted">
                    Saiu em <b className="num">{fmtDateTime(lastOut.at)}</b> por <b>{lastOut.userName}</b>
                    {lastOut.from && <> · estava em {lastOut.from}</>}
                  </p>
                )}
              </div>

              <div>
                <p className="mb-2 text-caption font-semibold">Motivo</p>
                <div className="grid gap-2 sm:grid-cols-3">
                  {RETURN_REASONS.map((r) => (
                    <label
                      key={r}
                      className={cx(
                        'flex min-h-12 cursor-pointer items-center gap-2.5 rounded-md border px-3.5 text-caption font-semibold capitalize transition',
                        reason === r ? 'border-brand bg-brand-50 text-brand' : 'border-line hover:border-brand-100',
                      )}
                    >
                      <input type="radio" name="motivo" checked={reason === r} onChange={() => setReason(r)} className="accent-brand" />
                      {r}
                    </label>
                  ))}
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-caption">
                <input type="checkbox" checked={opened || reason === 'frasco aberto que volta'} disabled={reason === 'frasco aberto que volta'} onChange={(e) => setOpened(e.target.checked)} className="size-4 accent-brand" />
                O frasco foi aberto (fica marcado como “já aberto” para sempre)
              </label>

              <Field label="Observação (obrigatória)">
                {(id) => <Textarea id={id} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: a pessoa operadora retirou o frasco de 100 ml por engano; a caixa voltou lacrada, sem marcas." />}
              </Field>

              <div className="rounded-md bg-brand-50 p-4">
                {map.loading && !map.data ? (
                  <p className="text-caption text-muted">Procurando a posição…</p>
                ) : !destino ? (
                  <Notice>Todas as posições estão cheias. Abra espaço ou cadastre uma nova posição antes de devolver este frasco.</Notice>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <MapPin size={20} className="mt-0.5 shrink-0 text-brand" />
                      <div>
                        <p className="text-body font-bold text-ink">
                          Volta para <span className="num text-brand">{destino}</span>
                        </p>
                        <p className="text-caption text-muted">
                          {troca
                            ? 'Posição escolhida por você.'
                            : sugestao?.kept
                              ? 'De onde ele saiu, e ainda cabe lá.'
                              : origem
                                ? `${origem} está cheia. ${destino} é a posição com mais espaço.`
                                : `Não dá para saber de onde ele saiu. ${destino} é a posição com mais espaço.`}
                        </p>
                      </div>
                    </div>
                    <label className="block w-full">
                      <span className="mb-1 block text-micro font-semibold text-muted">Precisa ir para outro lugar? Troque aqui:</span>
                    <Select value={destino} onChange={(e) => setTroca(e.target.value === sugestao?.code ? null : e.target.value)} className="h-11 text-caption" aria-label="Trocar a posição de destino">
                      {livres.map((c) => (
                        <option key={c.position.code} value={c.position.code}>
                          {c.position.code} · {freeAt(c)} {freeAt(c) === 1 ? 'vaga' : 'vagas'}
                          {c.position.code === origem ? ' (origem)' : ''}
                        </option>
                      ))}
                    </Select>
                    </label>
                  </div>
                )}
              </div>

              {act.error && <Notice>{act.error}</Notice>}
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="ghost" onClick={() => setBottle(null)}>
                  Cancelar
                </Button>
                <Button size="lg" disabled={act.busy || note.trim().length < 10 || !destino} onClick={salvar}>
                  <Undo2 size={18} /> {destino ? `Devolver para ${destino}` : 'Registrar devolução'}
                </Button>
              </div>
            </Card>
          )}
        </div>

        <aside>
          {can('historico') && (<>
          <SectionTitle>Saídas recentes</SectionTitle>
          <Card className="p-0">
            <ul className="divide-y divide-line">
              {outs.map((m) => (
                <li key={m.id}>
                  <button onClick={() => load(m.bottleCode)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-surface">
                    <span className="num w-[70px] shrink-0 text-caption font-bold text-brand">{m.bottleCode}</span>
                    <span className="min-w-0 flex-1 text-micro">
                      <span className="block truncate font-semibold text-ink">{bottleName(m.perfume)}</span>
                      <span className="block truncate text-muted">
                        {m.userName.split(' ')[0]} · {ago(m.at)}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </Card>
          {!outs.length && <p className="mt-2 text-micro text-muted">Nenhum frasco retirado recentemente.</p>}
          </>)}
        </aside>
      </div>
    </div>
  )
}
