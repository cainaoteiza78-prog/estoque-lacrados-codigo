import { RuleError, type Card, type Profile, type Repository, type Session } from './contract'
import type { upload } from '@vercel/blob/client'

const IDLE_PING_MS = 60_000

class Expired extends Error {}

async function call<T>(path: 'auth' | 'pessoas' | 'estoque' | 'compras' | 'cadastros' | 'insumos' | 'nota', body: Record<string, unknown>): Promise<T> {
  let res: Response
  try {
    res = await fetch(`./api/${path}`, {
      method: 'POST',
      credentials: 'same-origin',
      signal: AbortSignal.timeout(30_000),
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch {
    throw new RuleError('Sem conexão com o servidor. Confira a internet e tente de novo.')
  }
  let data: T & { error?: string; expired?: boolean }
  try { data = await res.json() as typeof data }
  catch { throw new RuleError(res.ok ? 'Sem conexão com o servidor. Confira a internet e tente de novo.' : 'Erro no servidor. Tente de novo em instantes.') }
  if (res.status === 401 && data.expired) throw new Expired(data.error)
  if (!res.ok) throw new RuleError(data.error ?? 'Erro no servidor. Tente de novo em instantes.')
  return data
}

export async function createServerRepository(options: { upload?: typeof upload } = {}): Promise<Repository> {
  let session: Session | null = null
  let lastPing = 0
  const listeners = new Set<(s: Session | null) => void>()

  const set = (s: Session | null) => {
    const changed = (s?.profile.id ?? null) !== (session?.profile.id ?? null) || JSON.stringify(s) !== JSON.stringify(session)
    session = s
    if (s) lastPing = Date.now()
    if (changed) listeners.forEach((cb) => cb(s))
  }
  const expire = () => set(null)

  clearLegacyStorage()

  /** Renova a sessão no servidor (no máximo 1×/min) e traz o perfil atualizado. */
  const ping = async (force = false) => {
    if (!session) return
    if (!force && Date.now() - lastPing < IDLE_PING_MS) return
    lastPing = Date.now()
    const r = await call<{ session: Session | null }>('auth', { op: 'sessao' })
    set(r.session)
  }
  // uso da tela conta como atividade, como no servidor
  if (typeof window !== 'undefined') {
    const onUse = () => void ping().catch(() => {})
    for (const ev of ['keydown', 'pointerdown', 'wheel', 'touchstart']) window.addEventListener(ev, onUse, { passive: true, capture: true })
  }

  /** Erro de sessão vencida derruba a sessão local e vira a mensagem padrão. */
  const guard = async <T>(fn: () => Promise<T>): Promise<T> => {
    try {
      return await fn()
    } catch (e) {
      if (e instanceof Expired) {
        expire()
        throw new RuleError(e.message)
      }
      throw e
    }
  }

  const rpc = <T>(path: 'estoque' | 'compras' | 'cadastros' | 'insumos' | 'nota', op: string, args: unknown[]): Promise<T> =>
    guard(async () => (await call<{ result: T }>(path,{ op,args })).result)

  const repo: Repository = {
    mode: 'servidor',

    async getSession() {
      try {
        const r = await call<{ session: Session | null }>('auth', { op: 'sessao' })
        set(r.session)
      } catch (e) {
        if (e instanceof Expired) set(null)
        else if (!session) throw e
      }
      return session
    },
    onSessionChange(cb) {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    async signInWithCard(uid) {
      const r = await call<{ session: Session }>('auth', { op: 'cartao', uid })
      set(r.session)
      return r.session
    },
    async signInWithPassword(username, password) {
      const r = await call<{ session: Session }>('auth', { op: 'senha', username, password })
      set(r.session)
      return r.session
    },
    async signOut() {
      set(null)
      await call('auth', { op: 'sair' }).catch(() => {})
    },
    identifyCard: (uid) => guard(async () => (await call<{ who: 'proprio' | 'outro' | null }>('auth', { op: 'identificar', uid })).who),

    listStock: (...args) => rpc('estoque','listStock',args),
    getBottle: (...args) => rpc('estoque','getBottle',args),
    listPositions: (...args) => rpc('estoque','listPositions',args),
    getMap: (...args) => rpc('estoque','getMap',args),
    listWaiting: (...args) => rpc('estoque','listWaiting',args),
    storeBottles: (...args) => rpc('estoque','storeBottles',args),
    withdrawBottles: (...args) => rpc('estoque','withdrawBottles',args),
    returnBottle: (...args) => rpc('estoque','returnBottle',args),
    checkPosition: (...args) => rpc('estoque','checkPosition',args),
    applyAdjustments: (...args) => rpc('estoque','applyAdjustments',args),
    listMovements: (...args) => rpc('estoque','listMovements',args),
    getReport: (...args) => rpc('estoque','getReport',args),
    listLots: (...args) => rpc('compras','listLots',args),
    getLot: (...args) => rpc('compras','getLot',args),
    createLot: (...args) => rpc('compras','createLot',args),
    updateLot: (...args) => rpc('compras','updateLot',args),
    markLabelsPrinted: (...args) => rpc('compras','markLabelsPrinted',args),
    finishLot: (...args) => rpc('compras','finishLot',args),
    deleteLot: async (...args) => { await rpc('compras','deleteLot',args) },
    listDeletedLots: (...args) => rpc('compras','listDeletedLots',args),
    setLotArchived: (...args) => rpc('compras','setLotArchived',args),
    setLotCosts: (...args) => rpc('compras','setLotCosts',args),
    listLotBottles: (...args) => rpc('compras','listLotBottles',args),
    listBrands: (...args) => rpc('cadastros','listBrands',args),
    saveBrand: (...args) => rpc('cadastros','saveBrand',args),
    removeBrand: async (...args) => { await rpc('cadastros','removeBrand',args) },
    listPerfumes: (...args) => rpc('cadastros','listPerfumes',args),
    savePerfume: (...args) => rpc('cadastros','savePerfume',args),
    removePerfume: async (...args) => { await rpc('cadastros','removePerfume',args) },
    listStoreMatches: (...args) => rpc('cadastros','listStoreMatches',args),
    linkStore: (...args) => rpc('cadastros','linkStore',args),
    listSuppliers: (...args) => rpc('cadastros','listSuppliers',args),
    saveSupplier: (...args) => rpc('cadastros','saveSupplier',args),
    removeSupplier: async (...args) => { await rpc('cadastros','removeSupplier',args) },
    savePosition: (...args) => rpc('cadastros','savePosition',args),
    movePosition: (...args) => rpc('cadastros','movePosition',args),
    listSections: (...args) => rpc('cadastros','listSections',args),
    saveSection: (...args) => rpc('cadastros','saveSection',args),
    moveSection: (...args) => rpc('cadastros','moveSection',args),
    removeSection: async (...args) => { await rpc('cadastros','removeSection',args) },
    removePosition: async (...args) => { await rpc('cadastros','removePosition',args) },
    listSupplies: (...args) => rpc('insumos','listSupplies',args),
    saveSupply: (...args) => rpc('insumos','saveSupply',args),
    removeSupply: async (...args) => { await rpc('insumos','removeSupply',args) },
    supplyIn: (...args) => rpc('insumos','supplyIn',args),
    supplyOut: (...args) => rpc('insumos','supplyOut',args),
    adjustSupply: (...args) => rpc('insumos','adjustSupply',args),
    listSupplyMoves: (...args) => rpc('insumos','listSupplyMoves',args),

    attachInvoice: (lotId,file) => guard(async () => {
      const prepared = await call<{ uploadId: string; pathname: string }>('nota',{ op:'preparar',lotId,name:file.name,size:file.size })
      try {
        await (options.upload ?? (await import('@vercel/blob/client')).upload)(prepared.pathname,file,{ access:'private',contentType:'application/pdf',handleUploadUrl:'./api/nota',abortSignal:AbortSignal.timeout(120_000) })
      } catch (error) {
        // A emissão do token usa o SDK; consulta a sessão para propagar eventual expiração.
        await ping(true)
        if (!session) throw new RuleError('Sessão encerrada. Aproxime o cartão de novo.')
        throw new RuleError(error instanceof Error ? error.message : 'Sem conexão com o servidor. Confira a internet e tente de novo.')
      }
      return (await call<{ result: import('./contract').Lot }>('nota',{ op:'concluir',lotId,uploadId:prepared.uploadId })).result
    }),
    getInvoiceFile: (lotId) => guard(async () => {
      let res: Response
      try {
        res = await fetch('./api/nota',{ method:'POST',credentials:'same-origin',headers:{ 'content-type':'application/json' },body:JSON.stringify({ op:'baixar',lotId }),signal:AbortSignal.timeout(90_000) })
      } catch { throw new RuleError('Sem conexão com o servidor. Confira a internet e tente de novo.') }
      if (res.status === 204) return null
      if (!res.ok) {
        const data = await res.json().catch(() => ({})) as { error?: string; expired?: boolean }
        if (res.status === 401 && data.expired) throw new Expired(data.error)
        throw new RuleError(data.error ?? 'Erro no servidor. Tente de novo em instantes.')
      }
      try { return await res.blob() }
      catch { throw new RuleError('Sem conexão com o servidor. Confira a internet e tente de novo.') }
    }),
    removeInvoice: (lotId) => guard(async () => (await call<{ result: import('./contract').Lot }>('nota',{ op:'remover',lotId })).result),

    listUsers: () => guard(async () => (await call<{ users: Profile[] }>('pessoas', { op: 'listar' })).users),
    saveUser: (input) =>
      guard(async () => {
        const r = await call<{ user: Profile }>('pessoas', { op: 'salvar', ...input })
        // o próprio perfil pode ter mudado
        if (r.user.id === session?.profile.id) await ping(true)
        return r.user
      }),
    setUserActive: (id, active) => guard(async () => void (await call('pessoas', { op: 'ativar', id, active }))),
    addCard: (userId, uid, label) => guard(async () => (await call<{ card: Card }>('pessoas', { op: 'cartao', userId, uid, label })).card),
    setCardActive: (userId, cardId, active) => guard(async () => void (await call('pessoas', { op: 'cartao-ativo', userId, cardId, active }))),
  }
  return repo
}

let cleared = false
function clearLegacyStorage() {
  if (cleared || typeof window === 'undefined') return
  cleared = true
  try { localStorage.removeItem('lacrados-demo-v1') } catch { /* armazenamento bloqueado */ }
  try { indexedDB.deleteDatabase('lacrados-demo-arquivos') } catch { /* armazenamento bloqueado */ }
}
