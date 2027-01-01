import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { createServerRepository } from './server-repo'
import type { Permission, Profile, Repository, Session } from './contract'

// Liga as telas ao servidor (api/ + Neon).
let repository: Promise<Repository> | undefined
const createRepository = () => (repository ??= createServerRepository())

interface Ctx {
  repo: Repository
  session: Session | null
  me: Profile | null
  can: (p: Permission) => boolean
  /** sobe a cada gravação: as consultas se refazem sozinhas */
  revision: number
  refresh: () => void
  reportError: (key: string, error: string | null) => void
}

const RepoCtx = createContext<Ctx | null>(null)

export function RepoProvider({ children, loading }: { children: ReactNode; loading: ReactNode }) {
  const [repo, setRepo] = useState<Repository | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(false)
  const [revision, setRevision] = useState(0)
  const [errors, setErrors] = useState<Record<string,string>>({})
  const [initError, setInitError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const reportError = useCallback((key: string, error: string | null) => {
    setErrors((old) => {
      if ((old[key] ?? null) === error) return old
      const next = { ...old }
      if (error) next[key] = error
      else delete next[key]
      return next
    })
  }, [])

  useEffect(() => {
    let alive = true
    let unsubscribe = () => {}
    createRepository().then(async (r) => {
      if (!alive) return
      unsubscribe = r.onSessionChange((p) => {
        setSession(p)
        setRevision((v) => v + 1)
      })
      const initial = await r.getSession()
      if (!alive) return
      setSession(initial)
      setRepo(r)
      setReady(true)
      setInitError(null)
    }).catch((e: unknown) => { if (alive) setInitError(e instanceof Error ? e.message : String(e)) })
    return () => {
      alive = false
      unsubscribe()
    }
  }, [attempt])

  const value = useMemo<Ctx | null>(
    () =>
      repo
        ? {
            repo,
            session,
            me: session?.profile ?? null,
            can: (p: Permission) => !!session?.profile.permissions.includes(p),
            revision,
            reportError,
            refresh: () => {
              setRevision((v) => v + 1)
              // o próprio perfil pode ter mudado (ex.: permissões)
              repo.getSession().then(setSession, () => {})
            },
          }
        : null,
    [repo, session, revision, reportError],
  )

  const message = initError ?? Object.values(errors)[0]
  const notice = message && (
    <div role="alert" className="no-print sticky top-0 z-[70] flex flex-wrap items-center justify-center gap-3 bg-danger-50 px-4 py-3 text-caption text-danger">
      <span>{message}</span>
      <button className="min-h-9 font-bold underline" onClick={() => initError ? setAttempt((n) => n+1) : setRevision((n) => n+1)}>Tentar de novo</button>
    </div>
  )
  if (!ready || !value) return <>{notice}{!initError && loading}</>
  return <RepoCtx.Provider value={value}>{notice}{children}</RepoCtx.Provider>
}

export function useRepo() {
  const ctx = useContext(RepoCtx)
  if (!ctx) throw new Error('RepoProvider ausente')
  return ctx
}

export interface QueryState<T> {
  data: T | undefined
  loading: boolean
  error: string | null
  reload: () => void
}

/** Consulta simples: refaz quando as chaves mudam ou depois de uma gravação. */
export function useQuery<T>(run: (repo: Repository) => Promise<T>, keys: unknown[]): QueryState<T> {
  const { repo, revision, reportError } = useRepo()
  const queryId = useId()
  const [data, setData] = useState<T>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  const runRef = useRef(run)
  runRef.current = run
  const key = JSON.stringify(keys)

  useEffect(() => { reportError(queryId,error) }, [reportError,queryId,error])
  useEffect(() => () => reportError(queryId,null), [reportError,queryId])

  useEffect(() => {
    let alive = true
    setLoading(true)
    runRef.current(repo)
      .then((d) => {
        if (!alive) return
        setData(d)
        setError(null)
      })
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [repo, key, revision, tick])

  return { data, loading, error, reload: useCallback(() => setTick((t) => t + 1), []) }
}

/** Gravação: devolve `run` (com estado de envio e erro) e atualiza as telas ao terminar. */
export function useAction() {
  const { repo, refresh } = useRepo()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const run = useCallback(
    async (fn: (repo: Repository) => Promise<unknown>, onDone?: () => void) => {
      setBusy(true)
      setError(null)
      try {
        await fn(repo)
        refresh()
        onDone?.()
        return true
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e))
        return false
      } finally {
        setBusy(false)
      }
    },
    [repo, refresh],
  )

  return { run, busy, error, setError }
}
