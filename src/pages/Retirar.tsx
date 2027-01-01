import { Nfc, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { ScanFeedback, ScanInput, feedback, type FeedbackMsg } from '../components/scan'
import { PerfumeName, PosChip, StatusBadge } from '../components/status'
import { Avatar, Button, Card, IconButton, Modelagem, PageHeader, cx } from '../components/ui'
import type { Bottle } from '../data/contract'
import { useRepo } from '../data/repo'
import { classify, supplyCode } from '../lib/codes'
import { fmtTime, nameVolume, plural } from '../lib/format'
import { useOnScan } from '../lib/scanner'
import { useScanQueue } from '../lib/scan-queue'
import { beep } from '../lib/sound'

const MOTIVOS = ['Decant', 'Venda do frasco inteiro', 'Troca / garantia', 'Brinde / influenciador', 'Avaria', 'Uso interno']

export function Retirar() {
  const { repo, session, refresh } = useRepo()
  const [params] = useSearchParams()
  const [list, setList] = useState<Bottle[]>([])
  const [msg, setMsg] = useState<FeedbackMsg | null>(null)
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState<string[]>([])
  const [done, setDone] = useState<{ n: number; at: string } | null>(null)

  // códigos já na lista ou sendo consultados (leitura dupla do leitor não entra duas vezes)
  const seen = useRef(new Set<string>())
  useEffect(() => {
    seen.current = new Set(list.map((b) => b.code))
  }, [list])

  const add = async (code: string) => {
    setDone(null)
    if (seen.current.has(code)) {
      beep.error()
      return setMsg(feedback('info', `${code} já está na lista`))
    }
    seen.current.add(code)
    let d
    try {
      d = await repo.getBottle(code)
    } catch (e) {
      seen.current.delete(code)
      setPending((old) => old.includes(code) ? old : [...old,code])
      beep.error()
      return setMsg(feedback('error', 'Não deu para ler o frasco', e instanceof Error ? e.message : String(e)))
    }
    setPending((old) => old.filter((c) => c !== code))
    if (!d || d.bottle.status === 'retirado' || d.bottle.status === 'extraviado') seen.current.delete(code)
    if (!d) {
      beep.error()
      return setMsg(feedback('error', `Código ${code} não encontrado`))
    }
    if (d.lotStatus === 'rascunho') {
      beep.error()
      seen.current.delete(code)
      return setMsg(feedback('error', `As etiquetas do lote ${d.bottle.lotCode} ainda não foram impressas`, 'Imprima as etiquetas em Compras antes de mexer nos frascos deste lote.'))
    }
    const b = d.bottle
    if (b.status === 'retirado' || b.status === 'extraviado') {
      beep.error()
      return setMsg(feedback('error', `${code} já está fora do estoque`, `Situação atual: ${b.status}.`))
    }
    beep.ok()
    setList((l) => (l.some((x) => x.code === b.code) ? l : [b, ...l]))
    setMsg(feedback('ok', nameVolume(b.perfume), b.positionCode ? `Saindo de ${b.positionCode}.` : 'Frasco ainda não tinha sido guardado.'))
  }

  const confirmar = async () => {
    if (busy) return
    if (pending.length) return setMsg(feedback('error', 'Há leituras pendentes', pending.join(', ')))
    setBusy(true)
    const submitted = new Set(list.map((b) => b.code))
    try {
      const ms = await repo.withdrawBottles(list.map((b) => b.code))
      beep.done()
      setDone({ n: ms.length, at: ms[0]?.at ?? new Date().toISOString() })
      setMsg(null)
      setList((current) => current.filter((b) => !submitted.has(b.code)))
      refresh()
    } catch (e) {
      beep.error()
      setMsg(feedback('error', 'Não deu para retirar', e instanceof Error ? e.message : String(e)))
    } finally {
      setBusy(false)
    }
  }

  const enqueue = useScanQueue(async (raw) => {
    const s = classify(raw)
    if (s.kind === 'frasco') await add(s.code)
    else {
      beep.error()
      setMsg(supplyCode(raw) ? feedback('error', 'Isso é um pacote de insumo', 'Insumos saem pela tela Insumos.') : feedback('error', 'Isso não é a etiqueta de um frasco', 'Na retirada, bipe só os frascos. A posição é liberada sozinha.'))
    }
  })
  useOnScan(enqueue)

  const pre = params.get('c')
  useEffect(() => {
    if (pre) add(pre)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pre])

  return (
    <div className="rise">
      <PageHeader title="Retirar frascos" />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          <ScanInput placeholder="Bipe o frasco que vai sair" />
          <ScanFeedback msg={msg} />
          {pending.length > 0 && <Card className="space-y-2 p-3"><p className="num text-caption text-danger">{pending.join(', ')}</p><Button variant="secondary" onClick={() => { for (const code of pending) enqueue(code) }}>Tentar leituras de novo</Button></Card>}
          {done && (
            <div className="flash rounded-lg bg-success px-5 py-5 text-white shadow-card">
              <p className="text-title">{plural(done.n, 'frasco retirado', 'frascos retirados')}</p>
              <p className="mt-1 text-caption text-white/80">
                Registrado às {fmtTime(done.at)} por {session?.profile.name}. As posições já foram liberadas.
              </p>
            </div>
          )}

          <Card className="p-0">
            <div className="flex items-center justify-between border-b border-line px-5 py-3">
              <p className="text-section">
                Vão sair <span className="num text-muted">· {list.length}</span>
              </p>
              {list.length > 0 && (
                <Button size="sm" variant="ghost" onClick={() => setList([])}>
                  Limpar
                </Button>
              )}
            </div>
            {list.length === 0 ? (
              <p className="px-5 py-8 text-center text-caption text-muted">Nenhum frasco bipado.</p>
            ) : (
              <ul className="max-h-[380px] divide-y divide-line overflow-y-auto">
                {list.map((b) => (
                  <li key={b.code} className="flash flex items-center gap-4 px-5 py-2.5">
                    <span className="num w-[72px] shrink-0 font-bold text-brand">{b.code}</span>
                    <span className="min-w-0 flex-1 text-caption">
                      <PerfumeName p={b.perfume} />
                    </span>
                    {b.positionCode ? <PosChip code={b.positionCode} /> : <StatusBadge status={b.status} />}
                    <IconButton label={`Tirar ${b.code} da lista`} onClick={() => setList((l) => l.filter((x) => x.code !== b.code))}>
                      <Trash2 size={16} />
                    </IconButton>
                  </li>
                ))}
              </ul>
            )}
            <div className="border-t border-line p-4">
              <Button block size="lg" variant="accent" disabled={!list.length || busy} onClick={confirmar}>
                {busy ? 'Registrando…' : list.length ? `Confirmar retirada de ${plural(list.length, 'frasco', 'frascos')}` : 'Confirmar retirada'}
              </Button>
            </div>
          </Card>
        </div>

        <aside className="space-y-4">
          <Card>
            <p className="text-micro font-bold uppercase tracking-[0.12em] text-muted">Retirando como</p>
            <div className="mt-3 flex items-center gap-3">
              <Avatar name={session!.profile.name} size="lg" />
              <div className="min-w-0">
                <p className="truncate text-section">{session!.profile.name}</p>
                <p className="flex items-center gap-1 text-micro text-muted">
                  <Nfc size={13} /> {session!.method === 'cartao' ? 'identificado pelo cartão' : 'identificado pela senha'}
                </p>
              </div>
            </div>
          </Card>
          <Modelagem label="Motivo · opcional, ainda não é gravado">
            <p className="mb-2.5 text-caption font-semibold">Para que é a retirada?</p>
            <div className="flex flex-wrap gap-1.5">
              {MOTIVOS.map((m) => (
                <span key={m} className={cx('rounded-full bg-white px-3 py-1.5 text-micro font-semibold text-muted ring-1 ring-line')}>
                  {m}
                </span>
              ))}
            </div>
          </Modelagem>
        </aside>
      </div>
    </div>
  )
}
