import { KeyRound, Nfc } from 'lucide-react'
import { useState } from 'react'
import { Navigate, useLocation } from 'react-router'
import { Brand } from '../components/Brand'
import { Button, Field, Input, Notice, cx } from '../components/ui'
import { useRepo } from '../data/repo'
import { useOnScan } from '../lib/scanner'
import { beep } from '../lib/sound'

export function Entrar() {
  const { repo, session } = useRepo()
  const location = useLocation()
  const [mode, setMode] = useState<'cartao' | 'senha'>('cartao')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [user, setUser] = useState('')
  const [pass, setPass] = useState('')
  const expired = (location.state as { expired?: boolean } | null)?.expired

  useOnScan(async (raw) => {
    if (busy) return
    setBusy(true)
    setErr(null)
    try {
      await repo.signInWithCard(raw)
      beep.done()
    } catch (e) {
      beep.error()
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }, mode === 'cartao')

  if (session) return <Navigate to="/" replace />

  const entrarSenha = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setErr(null)
    try {
      await repo.signInWithPassword(user, pass)
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <section className="shelf-frame relative flex flex-col justify-between overflow-hidden px-8 py-8 text-white lg:px-14 lg:py-12">
        <Brand onDark />
        <div className="relative my-10 lg:my-0">
          <p className="text-micro font-bold uppercase tracking-[0.2em] text-accent">Estoque de frascos lacrados</p>
          <h1 className="mt-3 max-w-md text-[2.25rem] font-extrabold leading-[1.08] tracking-tight lg:text-[2.75rem]">
            Cada frasco, com lugar, dono e custo.
          </h1>
          <p className="mt-4 max-w-sm text-body text-white/70">Entrada, guarda e retirada registradas por quem fez, na hora em que fez.</p>
        </div>
        <p className="text-micro text-white/50">Os registros não podem ser apagados. Uma correção vira um novo registro.</p>
        {/* ondas do cartão */}
        <div aria-hidden className="pointer-events-none absolute -bottom-24 -right-24 size-[420px] rounded-full border border-white/10" />
        <div aria-hidden className="pointer-events-none absolute -bottom-10 -right-10 size-[280px] rounded-full border border-white/10" />
        <div aria-hidden className="pointer-events-none absolute bottom-6 right-6 size-[150px] rounded-full border border-white/15" />
      </section>

      <section className="flex items-center justify-center bg-surface px-5 py-10">
        <div className="w-full max-w-[420px]">
          {expired && mode === 'cartao' && <div className="mb-4"><Notice tone="brand">A sessão foi encerrada por falta de uso. Aproxime o cartão de novo.</Notice></div>}

          {mode === 'cartao' ? (
            <div className="rise">
              <div className="flex flex-col items-center overflow-hidden rounded-lg border border-line bg-white px-6 py-9 text-center shadow-soft">
                <div className="relative grid size-28 place-items-center">
                  <span className={cx('absolute inset-0 rounded-full bg-brand/10', !busy && 'animate-ping [animation-duration:2.2s]')} />
                  <span className="absolute inset-3 rounded-full bg-brand/10" />
                  <span className="relative grid size-16 place-items-center rounded-full bg-brand text-white shadow-brand">
                    <Nfc size={30} />
                  </span>
                </div>
                <h2 className="mt-6 text-title">{busy ? 'Lendo cartão…' : 'Aproxime seu cartão'}</h2>
                <p className="mt-1.5 text-caption text-muted">Encoste o cartão ou chaveiro no leitor ao lado do notebook.</p>
                {err && (
                  <div className="mt-5 w-full">
                    <Notice>{err}</Notice>
                  </div>
                )}
              </div>


              <button
                onClick={() => {
                  setMode('senha')
                  setErr(null)
                }}
                className="mx-auto mt-5 flex min-h-11 items-center gap-2 text-caption font-semibold text-brand hover:underline"
              >
                <KeyRound size={16} /> ADM ou gestor fora do estoque? Entrar com senha
              </button>
            </div>
          ) : (
            <form onSubmit={entrarSenha} className="rise rounded-lg border border-line bg-white p-6 shadow-soft">
              <h2 className="text-title">Entrar com senha</h2>
              <p className="mt-1 text-caption text-muted">Só para ADM e gestor. Operadores entram com o cartão.</p>
              <div className="mt-5 space-y-4">
                <Field label="Usuário">{(id) => <Input id={id} value={user} onChange={(e) => setUser(e.target.value)} autoComplete="username" autoFocus />}</Field>
                <Field label="Senha">{(id) => <Input id={id} type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="current-password" />}</Field>
                {err && <Notice>{err}</Notice>}
                <Button type="submit" block size="lg" disabled={busy || !user || !pass}>
                  {busy ? 'Entrando…' : 'Entrar'}
                </Button>
                <Button
                  variant="ghost"
                  block
                  onClick={() => {
                    setMode('cartao')
                    setErr(null)
                  }}
                >
                  <Nfc size={16} /> Voltar para o cartão
                </Button>
              </div>
            </form>
          )}
        </div>
      </section>
    </div>
  )
}
