import { Search, Store } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Perfume, StoreVariant } from '../data/contract'
import { useAction, useQuery } from '../data/repo'
import { Badge, Button, Card, Notice, Skeleton } from './ui'

const volumes = (v: StoreVariant[]) => v.map((x) => x.label.replace(/ml$/i, ' ml')).join(' · ')

/** Os volumes do perfume na loja, na linha da lista (vazio = não ligado). */
export function StoreBadge({ perfume }: { perfume: Perfume }) {
  if (!perfume.store) return null
  return (
    <Badge tone="success" className="hidden sm:inline-flex">
      <Store size={12} /> {volumes(perfume.store.variants)}
    </Badge>
  )
}

/**
 * Liga o perfume ao decant da loja. A pessoa só confirma qual produto é;
 * os IDs de todas as variações (volumes) vêm juntos e ficam gravados no perfume.
 */
export function StoreLinkPicker({ perfume, onDone, skip }: { perfume: Perfume; onDone: (p: Perfume) => void; skip?: string }) {
  const [typed, setTyped] = useState('')
  const [text, setText] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setText(typed.trim()), 300)
    return () => clearTimeout(t)
  }, [typed])
  const matches = useQuery((r) => r.listStoreMatches(perfume.id, text), [perfume.id, text])
  const act = useAction()
  const link = (productId: number | null) => {
    let out: Perfume | null = null
    act.run(
      async (r) => {
        out = await r.linkStore(perfume.id, productId)
      },
      () => out && onDone(out),
    )
  }
  const linked = perfume.store

  return (
    <div className="space-y-4">
      <p className="text-caption">
        <span className="font-semibold">
          {perfume.name}
        </span>{' '}
        <span className="text-muted">{perfume.brand}</span>
      </p>

      {linked && (
        <Card className="space-y-2 ring-1 ring-success/30">
          <p className="flex items-center gap-2 text-caption font-semibold">
            <Store size={16} className="text-success" /> {linked.name}
          </p>
          <ul className="space-y-1 text-micro">
            {linked.variants.map((v) => (
              <li key={v.id} className="flex gap-3">
                <span className="w-12 font-semibold">{v.label}</span>
                <span className="num text-muted">{v.id}</span>
                <span className="truncate text-faint">{v.sku}</span>
              </li>
            ))}
          </ul>
          <Button variant="danger" size="sm" disabled={act.busy} onClick={() => link(null)}>
            Desligar da loja
          </Button>
        </Card>
      )}

      <label className="flex h-11 items-center gap-2 rounded-md border border-line px-3 focus-within:border-brand">
        <Search size={16} className="text-faint" />
        <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Buscar na loja" aria-label="Buscar na loja" className="min-w-0 flex-1 bg-transparent text-body outline-none" />
      </label>

      {matches.error && <Notice>{matches.error}</Notice>}
      {act.error && <Notice>{act.error}</Notice>}
      {matches.loading && !matches.data ? (
        <Skeleton className="h-40" />
      ) : !matches.data?.length ? (
        !matches.error && <p className="py-4 text-center text-caption text-muted">Nenhum produto da loja encontrado.</p>
      ) : (
        <ul className="divide-y divide-line rounded-lg border border-line" aria-label="Produtos da loja">
          {matches.data.map(({ product: x, linkedTo }) => {
            const current = linked?.productId === x.id
            return (
              <li key={x.id} className="flex items-center gap-3 px-4 py-3">
                <span className="min-w-0 flex-1 text-caption">
                  <span className="block font-semibold">
                    {x.name} {!x.published && <Badge>fora do ar</Badge>}
                  </span>
                  <span className="block text-micro text-muted">
                    {x.brands.filter((b) => !/^(masculinos|femininos|unissex)$/i.test(b)).join(', ')} · {volumes(x.variants)}
                  </span>
                  {linkedTo && <span className="block text-micro text-warning">Já ligado a {linkedTo}</span>}
                </span>
                {current ? (
                  <Badge tone="success">Ligado</Badge>
                ) : (
                  <Button size="sm" disabled={act.busy || !!linkedTo} onClick={() => link(x.id)}>
                    É este
                  </Button>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {skip && (
        <Button variant="ghost" block disabled={act.busy} onClick={() => onDone(perfume)}>
          {skip}
        </Button>
      )}
    </div>
  )
}
