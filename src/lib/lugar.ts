import type { PositionContent } from '../data/contract'

/** Quantos frascos ainda cabem numa posição. */
export const freeAt = (c: PositionContent) => Math.max(0, c.position.capacity - c.bottles.length)

export interface Spot {
  code: string
  free: number
  /** true = é a posição pedida (ainda tem espaço lá) */
  kept: boolean
}

/**
 * Onde o frasco deve ir: a posição de origem, se ainda couber; se estiver
 * cheia, a que tem mais espaço sobrando — preferindo o mesmo tipo de lugar
 * (nicho volta para nicho, posição de uma seção para a mesma seção).
 */
export function suggestPosition(map: PositionContent[], preferred: string | null, need = 1): Spot | null {
  const fits = map.filter((c) => c.position.active && freeAt(c) >= need)
  const home = preferred ? fits.find((c) => c.position.code === preferred) : undefined
  if (home) return { code: home.position.code, free: freeAt(home), kept: true }
  // "tipo de lugar" = a prateleira ou a mesma seção
  const where = (c: PositionContent) => c.position.sectionId ?? 'prateleira'
  const from = preferred ? map.find((c) => c.position.code === preferred) : undefined
  const kind = from ? where(from) : undefined
  const best = [...fits].sort(
    (a, b) =>
      Number(where(b) === kind) - Number(where(a) === kind) ||
      freeAt(b) - freeAt(a) ||
      a.position.code.localeCompare(b.position.code),
  )[0]
  return best ? { code: best.position.code, free: freeAt(best), kept: false } : null
}
