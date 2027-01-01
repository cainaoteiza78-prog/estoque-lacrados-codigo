import { ArrowLeft, Printer } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { Barcode } from '../components/Barcode'
import { LabelBox, LABELS_PER_SHEET, PrintSheets } from '../components/LabelSheet'
import { Button, Card, Input, Notice, PageHeader, Segmented } from '../components/ui'
import { positionBarcode, type BottleDetail, type PerfumeRef } from '../data/contract'
import { useQuery, useRepo } from '../data/repo'
import { classify } from '../lib/codes'
import { perfumeLabel, plural } from '../lib/format'

/** frasco que pode ganhar etiqueta avulsa: o lote já imprimiu as dele e o frasco ainda está no estoque */
const reprintable = (d: BottleDetail) => d.lotStatus !== 'rascunho' && (d.bottle.status === 'em_estoque' || d.bottle.status === 'aguardando_guarda')

/**
 * ?lote=ID   etiquetas de um lote (a primeira impressão tira o lote do rascunho)
 * ?pos=1A,T1 etiquetas de posição
 * ?frasco=0141-03 etiqueta avulsa de um frasco (reimpressão)
 * ?avulsa=1  campo para digitar o código de um frasco ou de uma posição
 */
export function Etiquetas() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const lotId = params.get('lote')
  const posParam = params.get('pos') ?? ''
  const bottleParam = params.get('frasco') ?? ''
  const [only, setOnly] = useState<'todos' | 'aguardando'>('todos')
  const bottles = useQuery((r) => (lotId ? r.listLotBottles(lotId) : Promise.resolve([])), [lotId])
  const lot = useQuery((r) => (lotId ? r.getLot(lotId) : Promise.resolve(null)), [lotId])
  const { repo, refresh } = useRepo()
  const draft = lot.data?.status === 'rascunho'
  const [err, setErr] = useState<string | null>(null)
  // a primeira impressão tira o lote do rascunho (a compra deixa de ser editável)
  const imprimir = async () => {
    setErr(null)
    if (lotId && draft) {
      try {
        await repo.markLabelsPrinted(lotId)
        refresh()
      } catch (e) {
        return setErr(e instanceof Error ? e.message : String(e))
      }
    }
    window.print()
  }

  const posList = useMemo(() => posParam.split(',').filter(Boolean), [posParam])
  const bottleList = useMemo(() => [...new Set(bottleParam.split(',').filter(Boolean))], [bottleParam])
  const singles = useQuery((r) => Promise.all(bottleList.map((c) => r.getBottle(c))), [bottleList])
  const okSingles = (singles.data ?? []).filter((d): d is BottleDetail => !!d && reprintable(d))
  const refused = bottleList.filter((c) => !okSingles.some((d) => d.bottle.code === c))

  const labels = posList.length
    ? posList.map((c) => ({ key: c, kind: 'pos' as const, code: c }))
    : bottleList.length
      ? okSingles.map((d) => ({ key: d.bottle.code, kind: 'frasco' as const, code: d.bottle.code, perfume: d.bottle.perfume }))
      : (bottles.data ?? []).filter((b) => only === 'todos' || b.status === 'aguardando_guarda').map((b) => ({ key: b.code, kind: 'frasco' as const, code: b.code, perfume: b.perfume }))

  const avulsa = params.has('avulsa') && !lotId && !posList.length && !bottleList.length
  const title = posList.length
    ? posList.length === 1
      ? `Etiqueta da posição ${posList[0]}`
      : 'Etiquetas de posição'
    : bottleList.length
      ? bottleList.length === 1
        ? `Etiqueta do frasco ${bottleList[0]}`
        : 'Etiquetas avulsas de frasco'
      : avulsa
        ? 'Etiqueta avulsa'
        : `Etiquetas do lote ${bottles.data?.[0]?.lotCode ?? ''}`

  return (
    <div className="rise">
      <button onClick={() => navigate(-1)} className="mb-3 inline-flex min-h-9 items-center gap-1.5 text-caption font-semibold text-muted hover:text-brand">
        <ArrowLeft size={16} /> Voltar
      </button>
      <PageHeader
        title={title}
        action={
          !avulsa && (
            <Button size="lg" onClick={imprimir} disabled={!labels.length}>
              <Printer size={18} /> Imprimir {plural(labels.length, 'etiqueta', 'etiquetas')}
            </Button>
          )
        }
      />

      {lotId && (
        <div className="mb-4">
          <Segmented
            value={only}
            onChange={setOnly}
            options={[
              { value: 'todos', label: 'Todas do lote' },
              { value: 'aguardando', label: 'Só as que aguardam guarda (reimpressão)' },
            ]}
          />
        </div>
      )}

      {avulsa && <Avulsa />}

      {draft && (
        <div className="mb-4">
          <Notice tone="brand">Confira a compra antes: depois de imprimir, o lote {lot.data?.code} não pode mais ser editado.</Notice>
        </div>
      )}
      {bottleList.length > 0 && !singles.loading && (
        <div className="mb-4 space-y-2">
          {okSingles.map((d) => (
            <p key={d.bottle.code} className="text-caption text-muted">
              <b className="num text-brand">{d.bottle.code}</b> · {perfumeLabel(d.bottle.perfume)}
              {d.bottle.positionCode ? ` · em ${d.bottle.positionCode}` : ' · aguardando guarda'}
            </p>
          ))}
          {refused.length > 0 && (
            <Notice>
              {refused.join(', ')}: não dá para imprimir avulso (código inexistente, frasco fora do estoque ou lote com etiquetas ainda não impressas — esse sai pela compra).
            </Notice>
          )}
        </div>
      )}
      {err && (
        <div className="mb-4">
          <Notice>{err}</Notice>
        </div>
      )}
      {!avulsa && (
        <>
          <Card className="mb-4 bg-brand-50 text-caption text-brand">
            Folha 10 × 15 cm (8 etiquetas) · {plural(Math.ceil(labels.length / LABELS_PER_SHEET), 'folha', 'folhas')} · escala 100% (tamanho real)
          </Card>
          <div className="flex flex-wrap gap-3 [zoom:1.3]">{renderLabels(labels)}</div>
        </>
      )}
      <PrintSheets labels={renderLabels(labels)} />
    </div>
  )
}

/** Digita o código de um frasco (0141-03) ou de uma posição (3A, CX-01) e vai para a etiqueta dele. */
function Avulsa() {
  const navigate = useNavigate()
  const positions = useQuery((r) => r.listPositions(), [])
  const [v, setV] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const go = () => {
    const codes = (positions.data ?? []).filter((p) => p.active).map((p) => p.code)
    const s = classify(v, codes)
    if (s.kind === 'frasco') return navigate(`/etiquetas?frasco=${encodeURIComponent(s.code)}`, { replace: true })
    if (s.kind === 'posicao' && codes.includes(s.code)) return navigate(`/etiquetas?pos=${encodeURIComponent(s.code)}`, { replace: true })
    setMsg(s.kind === 'posicao' ? `A posição ${s.code} não existe (ou está desativada).` : 'Digite o código de um frasco (ex.: 0141-03) ou de uma posição (ex.: 3A, CX-01).')
  }
  return (
    <Card className="mb-4 max-w-xl space-y-3">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          go()
        }}
      >
        <Input value={v} onChange={(e) => (setV(e.target.value), setMsg(null))} placeholder="Ex.: 0141-03 ou 3A" aria-label="Código do frasco ou da posição" className="num h-11 flex-1 text-body" autoFocus />
        <Button type="submit" disabled={!v.trim()}>
          Ver etiqueta
        </Button>
      </form>
      {msg && <Notice>{msg}</Notice>}
    </Card>
  )
}

type Label = { key: string; kind: 'pos'; code: string } | { key: string; kind: 'frasco'; code: string; perfume: PerfumeRef }

function renderLabels(labels: Label[]) {
  return labels.map((l) =>
    l.kind === 'frasco' ? (
      <LabelBox key={l.key}>
        <span className="line-clamp-2 w-full text-center text-[3.4mm] font-semibold leading-[1.15]">
          {l.perfume.name}
        </span>
        {/* tester na linha do volume: nome comprido ocupa as 2 linhas e cortaria o "(tester)" */}
        <span className="num text-[3.4mm] font-semibold leading-[1.15]">
          {l.perfume.tester && <span className="mr-[1mm] text-[2.9mm] font-bold">(tester)</span>}
          {l.perfume.volumeMl} ml
        </span>
        <Barcode value={l.code} height={50} module={2} className="mt-[1.2mm] h-[13mm] w-[44mm]" />
        <span className="num mt-[1mm] text-[4.6mm] font-bold leading-none tracking-[0.08em]">{l.code}</span>
      </LabelBox>
    ) : (
      <LabelBox key={l.key}>
        <span className="num text-[10mm] font-extrabold leading-none">{l.code}</span>
        <Barcode value={positionBarcode(l.code)} height={50} module={2} className="mt-[2mm] h-[15mm] w-[42mm]" />
      </LabelBox>
    ),
  )
}
