import {
  ArrowDownToLine,
  Barcode,
  BarChart3,
  Boxes,
  ClipboardCheck,
  History,
  House,
  LogOut,
  Menu,
  Nfc,
  Package,
  PackageMinus,
  ScanBarcode,
  Settings2,
  ShoppingBag,
  SprayCan,
  Undo2,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import type { Permission } from '../data/contract'
import { useRepo } from '../data/repo'
import { classify, supplyCode } from '../lib/codes'
import { useOnScan, useScanGuard } from '../lib/scanner'
import { beep } from '../lib/sound'
import { Brand } from './Brand'
import { ROLE_LABEL } from './status'
import { Avatar, cx, IconButton } from './ui'

interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  perm: Permission
  group: 'dia' | 'gestao' | 'adm'
}

export const NAV: NavItem[] = [
  { to: '/', label: 'Início', icon: House, perm: 'buscar', group: 'dia' },
  { to: '/guardar', label: 'Guardar e mover', icon: ArrowDownToLine, perm: 'guardar', group: 'dia' },
  { to: '/retirar', label: 'Retirar', icon: PackageMinus, perm: 'retirar', group: 'dia' },
  { to: '/estoque', label: 'Estoque e mapa', icon: Boxes, perm: 'buscar', group: 'dia' },
  { to: '/insumos', label: 'Insumos', icon: Package, perm: 'buscar', group: 'dia' },
  { to: '/compras', label: 'Compras e etiquetas', icon: ShoppingBag, perm: 'compras', group: 'gestao' },
  { to: '/codigos', label: 'Códigos das prateleiras', icon: Barcode, perm: 'buscar', group: 'gestao' },
  { to: '/perfumes', label: 'Cadastrar perfumes', icon: SprayCan, perm: 'cadastros', group: 'gestao' },
  { to: '/devolver', label: 'Devolver ao estoque', icon: Undo2, perm: 'devolver', group: 'gestao' },
  { to: '/inventario', label: 'Inventário', icon: ClipboardCheck, perm: 'inventario', group: 'gestao' },
  { to: '/historico', label: 'Histórico', icon: History, perm: 'historico', group: 'gestao' },
  { to: '/relatorios', label: 'Relatórios', icon: BarChart3, perm: 'historico', group: 'gestao' },
  { to: '/cadastros', label: 'Cadastros', icon: Settings2, perm: 'cadastros', group: 'adm' },
  { to: '/pessoas', label: 'Pessoas e cartões', icon: Users, perm: 'gerir_usuarios', group: 'adm' },
]

const GROUP_LABEL = { dia: 'Dia a dia', gestao: 'Gestão', adm: 'Configuração' }

/** Derruba a sessão depois de X minutos sem uso. Devolve os segundos restantes. */
function useIdle(minutes: number, onExpire: () => void) {
  const [left, setLeft] = useState(minutes * 60)
  const expire = useRef(onExpire)
  expire.current = onExpire
  useEffect(() => {
    let lastAct = Date.now()
    const act = () => (lastAct = Date.now())
    const evs = ['keydown', 'pointerdown', 'wheel', 'touchstart'] as const
    evs.forEach((e) => window.addEventListener(e, act, { passive: true, capture: true }))
    const id = setInterval(() => {
      const l = Math.max(0, Math.round(minutes * 60 - (Date.now() - lastAct) / 1000))
      setLeft(l)
      if (l === 0) expire.current()
    }, 1000)
    return () => {
      clearInterval(id)
      evs.forEach((e) => window.removeEventListener(e, act, { capture: true }))
    }
  }, [minutes])
  return left
}

function NavList({ onPick }: { onPick?: () => void }) {
  const { can } = useRepo()
  const items = NAV.filter((n) => can(n.perm))
  return (
    <nav className="flex flex-1 flex-col gap-4 overflow-y-auto">
      {(['dia', 'gestao', 'adm'] as const).map((g) => {
        const list = items.filter((n) => n.group === g)
        if (!list.length) return null
        return (
          <div key={g}>
            <p className="mb-1.5 px-4 text-micro font-bold uppercase tracking-[0.14em] text-faint">{GROUP_LABEL[g]}</p>
            <div className="flex flex-col gap-0.5">
              {list.map((n) => (
                <NavLink
                  key={n.to}
                  to={n.to}
                  end={n.to === '/'}
                  onClick={onPick}
                  className={({ isActive }) =>
                    cx(
                      'flex h-10 items-center gap-3 rounded-full px-4 text-caption font-semibold transition',
                      isActive ? 'bg-brand text-white shadow-brand' : 'text-muted hover:bg-brand-50 hover:text-brand',
                    )
                  }
                >
                  <n.icon size={18} />
                  <span className="flex-1 truncate">{n.label}</span>
                </NavLink>
              ))}
            </div>
          </div>
        )
      })}
    </nav>
  )
}

function SessionBox({ left, onExit }: { left: number; onExit: () => void }) {
  const { session } = useRepo()
  if (!session) return null
  const warn = left <= 60
  const mm = Math.floor(left / 60)
  const ss = String(left % 60).padStart(2, '0')
  return (
    <div className={cx('rounded-lg border p-3 transition', warn ? 'border-accent-2 bg-accent-50' : 'border-line bg-white')}>
      <div className="flex items-center gap-3">
        <Avatar name={session.profile.name} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-caption font-bold">{session.profile.name}</p>
          <p className="truncate text-micro text-muted">{ROLE_LABEL[session.profile.role]}</p>
        </div>
        <IconButton label="Sair" onClick={onExit}>
          <LogOut size={18} />
        </IconButton>
      </div>
      <div className={cx('mt-2 flex items-center justify-between gap-2 border-t pt-2 text-micro', warn ? 'border-accent text-accent-ink' : 'border-line text-muted')}>
        <span className="inline-flex items-center gap-1">
          {session.method === 'cartao' ? <Nfc size={13} /> : <ScanBarcode size={13} />}
          {session.method === 'cartao' ? 'Entrou com cartão' : 'Entrou com senha'}
        </span>
        <span className={cx('num font-semibold', warn && 'font-bold')} title={`A sessão cai após ${session.idleMinutes} min sem uso`} aria-live={warn ? 'polite' : 'off'}>
          {warn ? `Sai em ${ss}s` : `${mm}:${ss}`}
        </span>
      </div>
    </div>
  )
}

export function Shell() {
  const { repo, session } = useRepo()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [drawer, setDrawer] = useState(false)
  const [expired, setExpired] = useState(false)
  const sair = () => repo.signOut()
  const left = useIdle(session?.idleMinutes ?? 5, () => {
    setExpired(true)
    repo.signOut()
  })

  // leitura fora de uma tela de operação: abre a ficha do frasco, a posição no mapa ou o saldo do insumo
  useOnScan((raw) => {
    const s = classify(raw)
    const insumo = supplyCode(raw)
    if (insumo) {
      beep.ok()
      navigate(`/insumos?aba=saldo&i=${encodeURIComponent(insumo)}`)
    } else if (s.kind === 'frasco') {
      beep.ok()
      navigate(`/frasco/${s.code}`)
    } else if (s.kind === 'posicao') {
      beep.ok()
      navigate(`/estoque?pos=${encodeURIComponent(s.code)}`)
    } else beep.error()
  }, true, true)

  // cartão encostado com alguém dentro: não troca a pessoa, avisa (decisão do dono, 07/10/2026)
  const [cardMsg, setCardMsg] = useState<{ tone: 'danger' | 'brand'; text: string } | null>(null)
  useScanGuard((raw, forward) => {
    if (!session || classify(raw).kind !== 'outro' || supplyCode(raw)) return false
    repo
      .identifyCard(raw)
      .then((who) => {
        if (who === null) return forward()
        if (who === 'proprio') {
          beep.ok()
          setCardMsg({ tone: 'brand', text: `Você já está no sistema, ${session.profile.name}.` })
        } else {
          beep.error()
          setCardMsg({ tone: 'danger', text: `${session.profile.name} está usando o sistema. Para entrar com outro cartão, clique em Sair antes.` })
        }
      })
      .catch(forward)
    return true
  })
  useEffect(() => {
    if (!cardMsg) return
    const t = setTimeout(() => setCardMsg(null), 7000)
    return () => clearTimeout(t)
  }, [cardMsg])

  useEffect(() => setDrawer(false), [pathname])

  if (!session) return <Navigate to="/entrar" replace state={{ expired }} />

  return (
    <div className="min-h-dvh lg:flex">
      <aside className="no-print sticky top-0 hidden h-dvh w-[256px] shrink-0 flex-col gap-4 border-r border-line bg-white px-3 py-5 lg:flex">
        <div className="px-3 pb-2">
          <Brand />
        </div>
        <NavList />
        <SessionBox left={left} onExit={sair} />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 bg-brand text-white lg:hidden">
          <div className="flex h-14 items-center justify-between gap-3 px-4">
            <Brand onDark />
            <button onClick={() => setDrawer(true)} className="flex h-11 items-center gap-2 rounded-full bg-white/10 px-3.5 text-micro font-semibold active:bg-white/20">
              <Menu size={18} /> Menu
            </button>
          </div>
        </header>


        <main key={pathname} className="mx-auto w-full max-w-[1180px] flex-1 px-4 pb-24 pt-6 sm:px-6 lg:px-8 lg:pb-12">
          <Outlet />
        </main>
      </div>

      {drawer && (
        <div className="no-print fixed inset-0 z-50 bg-brand-3/40 lg:hidden" onClick={() => setDrawer(false)}>
          <div className="flex h-full w-[290px] max-w-[85vw] flex-col gap-4 bg-white px-3 py-5 shadow-card" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-3">
              <Brand />
              <IconButton label="Fechar menu" onClick={() => setDrawer(false)}>
                <X size={20} />
              </IconButton>
            </div>
            <NavList onPick={() => setDrawer(false)} />
            <SessionBox left={left} onExit={sair} />
          </div>
        </div>
      )}

      {cardMsg && (
        <div className="no-print fixed inset-x-0 top-3 z-[60] flex justify-center px-4">
          <div
            role={cardMsg.tone === 'danger' ? 'alert' : 'status'}
            className={cx(
              'flash flex max-w-[560px] items-center gap-3 rounded-lg px-4 py-3 text-caption font-semibold shadow-card',
              cardMsg.tone === 'danger' ? 'bg-danger text-white' : 'bg-brand text-white',
            )}
          >
            <Nfc size={18} className="shrink-0" />
            <span className="flex-1">{cardMsg.text}</span>
            {cardMsg.tone === 'danger' && (
              <button onClick={() => { setCardMsg(null); sair() }} className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full bg-white/15 px-3 font-bold hover:bg-white/25">
                <LogOut size={14} /> Sair
              </button>
            )}
            <IconButton label="Fechar aviso" onClick={() => setCardMsg(null)} className="size-9 text-white/80 hover:bg-white/15 hover:text-white">
              <X size={16} />
            </IconButton>
          </div>
        </div>
      )}

    </div>
  )
}

