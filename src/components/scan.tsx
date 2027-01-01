import { CheckCircle2, CircleAlert, Info, ScanBarcode } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useScanner } from '../lib/scanner'
import { cx } from './ui'

/**
 * Campo grande de leitura. O leitor "digita" aqui; Enter envia para a tela.
 * `sticky`: devolve o foco ao campo sozinho (a pessoa só bipa, sem clicar).
 */
export function ScanInput({ placeholder, sticky = true, hint, size = 'lg' }: { placeholder: string; sticky?: boolean; hint?: ReactNode; size?: 'lg' | 'md' }) {
  const { emit, last } = useScanner()
  const [v, setV] = useState('')
  const ref = useRef<HTMLInputElement>(null)
  const [pulse, setPulse] = useState(false)

  useEffect(() => {
    if (!last) return
    setPulse(true)
    const t = setTimeout(() => setPulse(false), 450)
    return () => clearTimeout(t)
  }, [last])

  useEffect(() => {
    if (!sticky) return
    const back = () => {
      const a = document.activeElement
      if (!a || a === document.body) ref.current?.focus({ preventScroll: true })
    }
    const id = setInterval(back, 800)
    return () => clearInterval(id)
  }, [sticky])

  return (
    <div>
      <label
        className={cx(
          'relative flex items-center gap-3 rounded-lg border-2 bg-white px-4 transition',
          pulse ? 'border-accent-2 shadow-[0_0_0_6px_rgb(253_188_174/0.35)]' : 'border-brand-100 focus-within:border-brand focus-within:shadow-[0_0_0_5px_rgb(69_101_120/0.12)]',
          size === 'lg' ? 'h-16' : 'h-13',
        )}
      >
        <ScanBarcode className="shrink-0 text-brand" size={size === 'lg' ? 26 : 22} />
        <input
          ref={ref}
          autoFocus
          value={v}
          onChange={(e) => setV(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              emit(v)
              setV('')
            }
          }}
          placeholder={placeholder}
          autoComplete="off"
          spellCheck={false}
          className={cx(
            'num min-w-0 flex-1 bg-transparent font-semibold tracking-wide focus-visible:outline-none text-ink outline-none placeholder:font-medium placeholder:tracking-normal placeholder:text-faint',
            size === 'lg' ? 'text-xl' : 'text-lg',
          )}
          aria-label={placeholder}
        />
        <span className="hidden shrink-0 items-center gap-1.5 text-micro font-semibold text-muted sm:flex">
          <span className="relative flex size-2.5">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60" />
            <span className="relative inline-flex size-2.5 rounded-full bg-success" />
          </span>
          Leitor pronto
        </span>
      </label>
      {hint && <p className="mt-2 text-caption text-muted">{hint}</p>}
    </div>
  )
}

export type FeedbackTone = 'ok' | 'error' | 'info'

export interface FeedbackMsg {
  tone: FeedbackTone
  title: string
  detail?: ReactNode
  at: number
}

export const feedback = (tone: FeedbackTone, title: string, detail?: ReactNode): FeedbackMsg => ({ tone, title, detail, at: Date.now() + Math.random() })

/** Faixa grande de retorno de cada leitura. */
export function ScanFeedback({ msg }: { msg: FeedbackMsg | null }) {
  if (!msg) return null
  const Icon = msg.tone === 'ok' ? CheckCircle2 : msg.tone === 'error' ? CircleAlert : Info
  return (
    <div
      key={msg.at}
      role={msg.tone === 'error' ? 'alert' : 'status'}
      className={cx(
        'flash flex items-start gap-3 rounded-lg px-4 py-3.5',
        msg.tone === 'ok' && 'bg-success-50 text-success',
        msg.tone === 'error' && 'bg-danger-50 text-danger',
        msg.tone === 'info' && 'bg-brand-50 text-brand',
      )}
    >
      <Icon size={24} className="mt-0.5 shrink-0" />
      <div className="min-w-0">
        <p className="text-body font-bold">{msg.title}</p>
        {msg.detail && <div className="mt-0.5 text-caption text-ink/75">{msg.detail}</div>}
      </div>
    </div>
  )
}
