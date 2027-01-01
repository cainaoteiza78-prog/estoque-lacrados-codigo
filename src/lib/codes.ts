// Leitura dos códigos. Frasco: "0142-07" (lote + sequência).
// Posição: etiqueta "P-1A" / "P-CX01"; digitado à mão também vale ("1a", "cx-01").

export type Scan = { kind: 'frasco'; code: string } | { kind: 'posicao'; code: string } | { kind: 'outro'; raw: string }

const BOTTLE = /^\d{4}-\d{2,3}$/

export function classify(raw: string, positionCodes: string[] = []): Scan {
  const s = raw.trim().toUpperCase()
  if (BOTTLE.test(s)) return { kind: 'frasco', code: s }
  // etiqueta impressa: "P-" + nome exato da posição (P-1A, P-CX-01)
  if (s.startsWith('P-') && s.length > 2) return { kind: 'posicao', code: s.slice(2) }
  // digitado à mão: aceita "cx01" para "CX-01"
  const withDash = s.replace(/^CX(\d+)$/, 'CX-$1')
  if (positionCodes.includes(s)) return { kind: 'posicao', code: s }
  if (positionCodes.includes(withDash)) return { kind: 'posicao', code: withDash }
  return { kind: 'outro', raw: s }
}

/**
 * Insumo: etiqueta "I-TAMPA" (o mesmo código em todo pacote do insumo); digitado à mão
 * sem o "I-" também vale, se bater com um código cadastrado. Devolve o código sem o "I-".
 */
export function supplyCode(raw: string, supplyCodes: string[] = []): string | null {
  return supplyScan(raw, supplyCodes)?.code ?? null
}

/** Como `supplyCode`, dizendo também se foi a etiqueta da caixa ("I-TAMPA-CX") ou a do pacote. */
export function supplyScan(raw: string, supplyCodes: string[] = []): { code: string; box: boolean } | null {
  const s = raw.trim().toUpperCase()
  const box = s.endsWith('-CX')
  const body = box ? s.slice(0, -3) : s
  if (body.startsWith('I-') && body.length > 2) return { code: body.slice(2), box }
  return supplyCodes.includes(body) ? { code: body, box } : null
}
