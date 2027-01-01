// Catálogo da loja (Nuvemshop), só leitura. Entram só os decants (feitos do frasco cheio):
// amostras, miniaturas, kits, cadastros antigos (NTM), embalagens e insumos ficam de fora.
import { AsyncLocalStorage } from 'node:async_hooks'
import { RuleError, type StoreProduct } from './contract.js'

const CACHE_MS = 5 * 60_000
const LEFT_OUT = /^\s*(\((amostra|ntm|miniatura|lacrado|embalagem|outros|perfume raro)\b|amostra\b|kit\b|insumo\b)/i

interface ApiVariant { id: number; sku: string | null; values: { pt?: string }[] }
interface ApiProduct {
  id: number
  name: { pt?: string }
  published: boolean
  categories: { name: { pt?: string }; parent: number | null }[]
  variants: ApiVariant[]
}

/** "2ml" → 2 · "1,5 ml" → 1.5 · outro texto → null */
const volumeOf = (label: string) => {
  const m = label.match(/^\s*(\d+(?:[.,]\d+)?)\s*ml\s*$/i)
  return m ? Number(m[1].replace(',', '.')) : null
}

export function toStoreProducts(raw: ApiProduct[]): StoreProduct[] {
  return raw.flatMap((p) => {
    const full = p.name.pt ?? ''
    if (LEFT_OUT.test(full)) return []
    const variants = p.variants
      .map((v) => {
        const label = v.values[0]?.pt ?? ''
        return { id: v.id, label, volumeMl: volumeOf(label), sku: v.sku || null }
      })
      .filter((v) => v.volumeMl !== null)
      .sort((a, b) => a.volumeMl! - b.volumeMl!)
    if (!variants.length) return []
    return [{
      id: p.id,
      name: full.replace(/^\s*\(decant\)\s*/i, '').trim(),
      brands: p.categories.filter((c) => c.parent !== null).map((c) => c.name.pt ?? '').filter(Boolean),
      published: p.published,
      variants,
    }]
  })
}

let cache: { at: number; products: StoreProduct[] } | null = null

async function download(): Promise<StoreProduct[]> {
  const token = process.env.NUVEMSHOP_ACCESS_TOKEN, store = process.env.NUVEMSHOP_STORE_ID
  if (!token || !store) throw new RuleError('A ligação com a loja não está configurada no servidor.')
  const raw: ApiProduct[] = []
  for (let page = 1; page <= 20; page++) {
    const res = await fetch(`https://api.tiendanube.com/v1/${store}/products?per_page=200&page=${page}&fields=id,name,published,categories,variants`, {
      headers: { Authentication: `bearer ${token}`, 'User-Agent': (() => { const override = process.env.NUVEMSHOP_USER_AGENT; if (override && /[\u0000-\u001f\u007f]/.test(override)) throw new Error('User-Agent inválido'); return override?.trim() || 'Estoque Demo (portfolio-demo@example.invalid)'; })() },
      signal: AbortSignal.timeout(15_000),
    }).catch(() => null)
    // a Nuvemshop responde 404 depois da última página
    if (res?.status === 404) break
    if (!res?.ok) throw new RuleError('Não deu para ler os produtos da loja agora. Tente de novo em instantes.')
    const batch = await res.json() as ApiProduct[]
    raw.push(...batch)
    if (batch.length < 200) break
  }
  return toStoreProducts(raw)
}

const injected = new AsyncLocalStorage<() => Promise<StoreProduct[]>>()
/** Testes trocam a loja por um catálogo fixo, sem rede. */
export const withStoreCatalog = <T>(catalog: () => Promise<StoreProduct[]>, run: () => T) => injected.run(catalog, run)

export async function storeCatalog(): Promise<StoreProduct[]> {
  const test = injected.getStore()
  if (test) return test()
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.products
  cache = { at: Date.now(), products: await download() }
  return cache.products
}
