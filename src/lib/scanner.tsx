import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

// Leitores de código de barras e de cartão NFC funcionam como teclado:
// "digitam" o código muito rápido e apertam Enter. Aqui isso vira um evento de leitura.
//
// · Se o foco estiver num campo de leitura (<ScanInput>), o próprio campo trata o Enter.
// · Fora de campos, a digitação rápida é capturada no documento inteiro.
// · Cada tela registra o que fazer com a leitura (a última registrada ganha).

type Handler = (raw: string) => void
/** Vê a leitura antes da tela. Devolve true se ficou com ela; `forward` entrega à tela depois. */
type Guard = (raw: string, forward: () => void) => boolean

interface Ctx {
  push: (h: { current: Handler }, fallback?: boolean) => () => void
  setGuard: (g: { current: Guard } | null) => void
  emit: (raw: string) => void
  last: { raw: string; at: number } | null
}

const ScanCtx = createContext<Ctx | null>(null)

const FAST_MS = 45
const MIN_LEN = 4

const isTyping = (el: Element | null) =>
  !!el && (el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !['checkbox', 'radio', 'button'].includes(el.type)) || el instanceof HTMLSelectElement || (el as HTMLElement).isContentEditable)

export function ScannerProvider({ children }: { children: ReactNode }) {
  const stack = useRef<{ current: Handler }[]>([])
  const guard = useRef<{ current: Guard } | null>(null)
  const [last, setLast] = useState<Ctx['last']>(null)

  const emit = useCallback((raw: string) => {
    const code = raw.trim()
    if (!code) return
    setLast({ raw: code, at: Date.now() })
    const forward = () => stack.current.at(-1)?.current(code)
    if (guard.current?.current(code, forward)) return
    forward()
  }, [])

  const setGuard = useCallback((g: { current: Guard } | null) => {
    guard.current = g
  }, [])

  const push = useCallback((h: { current: Handler }, fallback = false) => {
    if (fallback) stack.current.unshift(h)
    else stack.current.push(h)
    return () => {
      stack.current = stack.current.filter((x) => x !== h)
    }
  }, [])

  useEffect(() => {
    let buf = ''
    let lastAt = 0
    let fast = true
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(document.activeElement)) return
      if (e.ctrlKey || e.altKey || e.metaKey) return
      const t = performance.now()
      if (t - lastAt > 300) {
        buf = ''
        fast = true
      } else if (buf && t - lastAt > FAST_MS) fast = false
      lastAt = t
      if (e.key === 'Enter') {
        if (buf.length >= MIN_LEN && fast) {
          e.preventDefault()
          emit(buf)
        }
        buf = ''
        return
      }
      if (e.key.length === 1) buf += e.key
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [emit])

  const value = useMemo(() => ({ push, setGuard, emit, last }), [push, setGuard, emit, last])
  return <ScanCtx.Provider value={value}>{children}</ScanCtx.Provider>
}

export function useScanner() {
  const ctx = useContext(ScanCtx)
  if (!ctx) throw new Error('ScannerProvider ausente')
  return ctx
}

/**
 * Registra o que a tela faz com cada leitura enquanto estiver montada.
 * `fallback`: fica no fundo da pilha (usado pela moldura, que monta depois das telas).
 */
export function useOnScan(handler: Handler, enabled = true, fallback = false) {
  const { push } = useScanner()
  const ref = useRef(handler)
  ref.current = handler
  useEffect(() => {
    if (!enabled) return
    return push(ref, fallback)
  }, [push, enabled, fallback])
}

/** Uma só por vez (a moldura usa para pegar cartão encostado com alguém já dentro). */
export function useScanGuard(guard: Guard) {
  const { setGuard } = useScanner()
  const ref = useRef(guard)
  ref.current = guard
  useEffect(() => {
    setGuard(ref)
    return () => setGuard(null)
  }, [setGuard])
}
