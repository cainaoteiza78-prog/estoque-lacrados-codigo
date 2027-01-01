import { nameKey, ROLE_PRESET, type Section, type Brand, type Perfume, type Position, type Profile, type Supplier, type MovementKind, type SignInMethod, type BottleStatus, type Supply, type SupplyMoveKind } from './contract'

// Dados fictícios da demonstração; catálogo e fornecedores são identificadores demonstrativos.
// quantidades, custos e autores do histórico são inventados.

export interface UserRow extends Profile {
  password: string | null
}
export interface LotRow {
  id: string
  number: number
  supplierId: string
  date: string
  invoice: string | null
  /** PDF da nota: o arquivo fica no IndexedDB (ver demo-repo), aqui só os dados */
  invoiceFile?: { name: string; size: number; uploadedAt: string; uploadedBy: string } | null
  freight: number | null
  costEstimated: boolean
  createdBy: string
  createdAt: string
  /** volumeMl: volume dos frascos da linha · contentMl: chegaram abertos com esse tanto (ausente/null = cheios) */
  items: { perfumeId: string; quantity: number; volumeMl: number; unitCost: number | null; contentMl?: number | null; tester?: boolean }[]
  /** etiquetas impressas: a partir daí a compra não pode mais ser editada */
  labelsPrintedAt: string | null
  /** compra finalizada (todos os frascos guardados) */
  closedAt: string | null
  closedBy: string | null
  /** compra finalizada arquivada (fora da lista principal) */
  archivedAt?: string | null
  archivedBy?: string | null
  /** auditoria das correções de custo: o valor anterior nunca se perde */
  costRevisions?: { at: string; userId: string; before: { unitCosts: (number | null)[]; freight: number | null; costEstimated: boolean }; after: { unitCosts: number[]; freight: number | null; costEstimated: boolean } }[]
}
export interface BottleRow {
  code: string
  lotId: string
  itemIndex: number
  perfumeId: string
  status: BottleStatus
  positionCode: string | null
  opened: boolean
  /** ml que veio no frasco, se chegou com menos que o volume do perfume */
  contentMl?: number | null
  enteredAt: string
  updatedAt: string
}
export interface MovementRow {
  id: string
  at: string
  kind: MovementKind
  bottleCode: string
  from: string | null
  to: string | null
  userId: string
  via: SignInMethod
  reason: string | null
  note: string | null
}
/** compra apagada: só o registro, com o porquê (os frascos e movimentações dela somem) */
export interface DeletedLotRow {
  number: number
  supplierId: string
  date: string
  bottleCount: number
  createdBy: string
  deletedAt: string
  deletedBy: string
  reason: string
}
export interface DB {
  version: number
  users: UserRow[]
  brands: Brand[]
  perfumes: Perfume[]
  suppliers: Supplier[]
  positions: Position[]
  sections: Section[]
  lots: LotRow[]
  bottles: BottleRow[]
  movements: MovementRow[]
  /** compras apagadas (ausente em dados gravados antes de 16/10/2026) */
  deletedLots?: DeletedLotRow[]
  /** insumos e os registros deles (ausentes em dados gravados antes de 19/10/2026: a semente entra na hora) */
  supplies?: Supply[]
  supplyMoves?: SupplyMoveRow[]
  /** `lastAt`: último uso (ms). A sessão cai sozinha depois de X minutos, mesmo com a aba fechada. */
  session: { userId: string; method: SignInMethod; lastAt: number } | null
  seq: number
}

/** entrada, saída ou ajuste de um insumo · `units` do ajuste é a diferença (pode ser negativa) */
export interface SupplyMoveRow {
  id: string
  at: string
  kind: SupplyMoveKind
  supplyId: string
  units: number
  balanceAfter: number
  userId: string
  via: SignInMethod
  note: string | null
}

export const DB_VERSION = 8


export const SEED_SUPPLIES: Supply[] = [
  { id: 'i-tampa', name: 'Sobre tampa preta', packSize: 75, boxSize: 600, code: 'TAMPA', active: true },
  { id: 'i-f8', name: 'Frasco 8 ml', packSize: 100, boxSize: 800, code: 'F8', active: true },
  { id: 'i-f15', name: 'Frasco 15 ml', packSize: 125, boxSize: 1000, code: 'F15', active: true },
  { id: 'i-f30', name: 'Frasco 30 ml', packSize: 150, boxSize: 1200, code: 'F30', active: true },
  { id: 'i-valvula', name: 'Válvula recrave 15 mm', packSize: 175, boxSize: 1400, code: 'VALV', active: true },
]

/** Saldo de exemplo dos insumos: algumas entradas e saídas fictícias nos últimos dias. */
export function seedSupplies(now = Date.now()): { supplies: Supply[]; supplyMoves: SupplyMoveRow[] } {
  const at = (daysAgo: number, hour: number) => new Date(now - daysAgo * 86_400_000 + (hour - 12) * 3_600_000).toISOString()
  // insumo, tipo, unidades, dias atrás, autor, hora
  const plan: [string, SupplyMoveKind, number, number, string, number][] = [
    ['i-tampa', 'entrada', 4000, 20, 'demo-stock-user-05', 10],
    ['i-f8', 'entrada', 1500, 20, 'demo-stock-user-05', 10],
    ['i-f15', 'entrada', 1000, 18, 'demo-stock-user-05', 11],
    ['i-f30', 'entrada', 298, 18, 'demo-stock-user-05', 11],
    ['i-valvula', 'entrada', 1000, 18, 'demo-stock-user-05', 11],
    ['i-tampa', 'saida', 400, 12, 'demo-stock-user-06', 15],
    ['i-f8', 'saida', 300, 12, 'demo-stock-user-06', 15],
    ['i-valvula', 'saida', 200, 9, 'demo-stock-user-07', 14],
    ['i-f15', 'saida', 250, 6, 'demo-stock-user-08', 16],
    ['i-tampa', 'saida', 800, 3, 'demo-stock-user-07', 9],
    ['i-f8', 'saida', 150, 2, 'demo-stock-user-06', 17],
  ]
  const bal = new Map<string, number>()
  const supplyMoves = plan.map(([supplyId, kind, units, days, userId, hour], i): SupplyMoveRow => {
    const after = (bal.get(supplyId) ?? 0) + (kind === 'saida' ? -units : units)
    bal.set(supplyId, after)
    return { id: `im-${i + 1}`, at: at(days, hour), kind, supplyId, units, balanceAfter: after, userId, via: 'cartao', note: null }
  })
  return { supplies: SEED_SUPPLIES.map((x) => ({ ...x })), supplyMoves }
}

/** id estável da marca a partir do nome (semente e migração) */
const brandId = (name: string) =>
  'b-' +
  name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

/**
 * Traz dados gravados por uma versão anterior da demonstração para a atual,
 * sem perder o que a pessoa já lançou. Devolve null se não souber migrar.
 */
export function migrate(db: DB): DB | null {
  // 5 → 6: marcas viraram cadastro próprio
  if (db.version === 5) {
    // "Dior" e "dior" viram a mesma marca (o id ignora maiúsculas e acentos)
    const byId = new Map<string, string>()
    db.perfumes.forEach((p) => byId.has(brandId(p.brand)) || byId.set(brandId(p.brand), p.brand))
    db.brands = [...byId].map(([id, name]) => ({ id, name, active: true })).sort((a, b) => a.name.localeCompare(b.name))
    db.perfumes = db.perfumes.map((p) => ({ ...p, brandId: brandId(p.brand), brand: byId.get(brandId(p.brand))! }))
    db.version = 6
  }
  // 6 → 7: o volume saiu do cadastro do perfume e foi para cada linha da compra
  if (db.version === 6) {
    const old = db.perfumes as (Perfume & { volumeMl?: number })[]
    const vol = new Map(old.map((p) => [p.id, p.volumeMl ?? 100]))
    db.lots.forEach((l) => l.items.forEach((it) => (it.volumeMl = it.volumeMl ?? vol.get(it.perfumeId) ?? 100)))
    // o que só mudava de volume vira um perfume só
    const keep = new Map<string, string>()
    const to = new Map<string, string>()
    old.forEach((p) => {
      const k = `${p.brandId}|${nameKey(p.name)}|${(p as { concentration?: string }).concentration ?? ''}`
      if (!keep.has(k)) keep.set(k, p.id)
      to.set(p.id, keep.get(k)!)
    })
    db.lots.forEach((l) => l.items.forEach((it) => (it.perfumeId = to.get(it.perfumeId) ?? it.perfumeId)))
    db.bottles.forEach((b) => (b.perfumeId = to.get(b.perfumeId) ?? b.perfumeId))
    db.perfumes = old
      .filter((p) => to.get(p.id) === p.id)
      .map(({ volumeMl: _v, ...p }) => ({ ...p, active: old.some((x) => to.get(x.id) === p.id && x.active) }))
    db.version = 7
  }
  // 7 → 8: "Em cima da prateleira" e "Caixas" viraram seções cadastráveis
  if (db.version === 7) {
    db.sections = [...SEED_SECTIONS]
    db.positions = db.positions.map((p) => {
      const old = p.kind as string
      if (old === 'nicho') return { ...p, sectionId: null }
      if (old === 'secao' && p.sectionId) return p
      return { ...p, kind: 'secao', sectionId: old === 'topo' ? 'sec-topo' : 'sec-caixas' }
    })
    db.version = 8
  }
  return db.version === DB_VERSION ? db : null
}

export const SEED_SECTIONS: Section[] = [
  { id: 'sec-topo', name: 'Em cima da prateleira', order: -1 },
  { id: 'sec-caixas', name: 'Caixas', order: 1 },
]

// gerador determinístico: a demo abre sempre igual
function rng(seed: number) {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296
    return s / 4294967296
  }
}

const P: [string, string, string, number, number][] = Array.from({length:44}, (_, i) => ['Marca ficticia '+(1+(i%8)), 'Fragrancia ficticia '+(i+1), ['EDT','EDP','Parfum'][i%3], [30,50,80,100,125][i%5], 120+i*14])

const OPERATORS = ['demo-stock-user-06','demo-stock-user-07','demo-stock-user-08','demo-stock-user-09']

export function buildSeed(now = Date.now()): DB {
  const r = rng(20260917)
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)]
  const iso = (daysAgo: number, hour = 10) => {
    const d = new Date(now - daysAgo * 86_400_000)
    d.setUTCHours(hour + 3, Math.floor(r() * 60), Math.floor(r() * 60), 0)
    return d.toISOString()
  }
  const day = (daysAgo: number) => new Date(now - daysAgo * 86_400_000 - 3 * 3_600_000).toISOString().slice(0, 10)
  const created = iso(75)

  const user = (id: string, name: string, role: UserRow['role'], extra: Partial<UserRow> = {}): UserRow => ({
    id,
    name: `${name} (exemplo)`,
    role,
    permissions: [...ROLE_PRESET[role]],
    active: true,
    username: null,
    password: null,
    cards: [],
    isOwner: false,
    createdAt: created,
    ...extra,
  })
  const users: UserRow[] = [
    user("demo-stock-user-01", "Gestor Demo", "gestor", {username: "gestor-demo", password: "demo1234"}),
    user("demo-stock-user-02", "Operador Demo", "operador", {cards:[{id:"demo-card-local", uid:"DEMO123", label:"Cartao ficticio", active:true, createdAt:created}]}),
    user("demo-stock-user-03", "Administrador Demo", "adm", {username: "demo", password: "demo1234", isOwner: true}),
    user('demo-stock-user-04', 'Pessoa fictícia 1', 'adm'),
    user('demo-stock-user-05', 'Pessoa fictícia 2', 'gestor'),
    user('demo-stock-user-06', 'Pessoa fictícia 3', 'operador'),
    user('demo-stock-user-07', 'Pessoa fictícia 4', 'operador'),
    user('demo-stock-user-08', 'Pessoa fictícia 5', 'operador'),
    user('demo-stock-user-09', 'Pessoa fictícia 6', 'operador'),
    user('demo-stock-user-10', 'Pessoa fictícia 7', 'operador'),
  ]

  const brands: Brand[] = [...new Set(P.map((x) => x[0]))].sort((a, b) => a.localeCompare(b)).map((name) => ({ id: brandId(name), name, active: true }))
  // cada linha de P é um perfume num volume; o cadastro guarda o perfume uma vez só (sem volume)
  const perfumes: Perfume[] = []
  const variants = P.map(([brand, name, concentration, volumeMl, cost], i) => {
    const full = `${name} ${concentration}`
    let pf = perfumes.find((x) => x.brand === brand && x.name === full)
    if (!pf) {
      pf = { id: `p-${String(i + 1).padStart(3, '0')}`, brandId: brandId(brand), brand, name: full, active: true }
      perfumes.push(pf)
    }
    return { key: `${pf.id}@${volumeMl}`, perfumeId: pf.id, volumeMl, cost }
  })

  const suppliers: Supplier[] = [
    { id: "demo-supplier-01", name: 'Fornecedor fictício 1', active: true },
    { id: "demo-supplier-02", name: 'Fornecedor fictício 2', active: true },
    { id: "demo-supplier-03", name: 'Fornecedor fictício 3', active: true },
    { id: "demo-supplier-04", name: 'Fornecedor fictício 4', active: true },
    { id: "demo-supplier-05", name: 'Fornecedor fictício 5', active: false },
  ]

  const positions: Position[] = []
  for (let row = 1; row <= 4; row++)
    for (let col = 1; col <= 4; col++)
      positions.push({ id: `pos-${row}${col}`, code: `${row}${'ABCD'[col - 1]}`, kind: 'nicho', sectionId: null, row, col, note: null, capacity: 10, active: true })
  positions.push(
    { id: 'pos-t1', code: 'T1', kind: 'secao', sectionId: 'sec-topo', row: null, col: null, note: 'Em cima da prateleira, lado esquerdo', capacity: 14, active: true },
    { id: 'pos-t2', code: 'T2', kind: 'secao', sectionId: 'sec-topo', row: null, col: null, note: 'Em cima da prateleira, lado direito', capacity: 14, active: true },
    { id: 'pos-cx1', code: 'CX-01', kind: 'secao', sectionId: 'sec-caixas', row: null, col: null, note: 'Caixa branca grande', capacity: 24, active: true },
    { id: 'pos-cx2', code: 'CX-02', kind: 'secao', sectionId: 'sec-caixas', row: null, col: null, note: 'Caixa de papelão · nichos (árabes)', capacity: 18, active: true },
    { id: 'pos-cx3', code: 'CX-03', kind: 'secao', sectionId: 'sec-caixas', row: null, col: null, note: 'Caixa embaixo da mesa', capacity: 18, active: true },
  )
  const shelf = positions.filter((p) => p.kind === 'nicho').map((p) => p.code)
  // ninguém guarda acima da lotação: a semente respeita a mesma regra das telas
  const capOf = new Map(positions.map((p) => [p.code, p.capacity]))
  const used = new Map<string, number>(positions.map((p) => [p.code, 0]))
  const fits = (code: string) => (used.get(code) ?? 0) < (capOf.get(code) ?? 0)
  const take = (code: string) => {
    used.set(code, (used.get(code) ?? 0) + 1)
    return code
  }
  // cada marca tende a ficar no mesmo nicho, como na vida real
  const brandHome = new Map<string, string>()
  const homeOf = (brand: string) => {
    if (!brandHome.has(brand)) brandHome.set(brand, shelf[brandHome.size % shelf.length])
    return brandHome.get(brand)!
  }
  const wanted = (brand: string) => {
    const x = r()
    if (x < 0.72) return homeOf(brand)
    if (x < 0.82) return pick(['T1', 'T2'])
    if (x < 0.92) return pick(['CX-01', 'CX-02', 'CX-03'])
    return pick(shelf)
  }
  const placeFor = (brand: string) => {
    const first = wanted(brand)
    if (fits(first)) return take(first)
    // cheia: vai para a que tem mais espaço sobrando
    const free = positions.filter((p) => fits(p.code)).sort((a, b) => a.capacity - (used.get(a.code) ?? 0) - (b.capacity - (used.get(b.code) ?? 0)))
    return take(free[free.length - 1]?.code ?? first)
  }

  const lots: LotRow[] = []
  const bottles: BottleRow[] = []
  const movements: MovementRow[] = []
  let mseq = 0
  const mov = (m: Omit<MovementRow, 'id'>) => movements.push({ id: `m-${++mseq}`, ...m })

  const plan: { daysAgo: number; supplier: string; by: string; items: number; estimated?: boolean; pending?: boolean; freight?: number | null; stored?: boolean }[] = [
    { daysAgo: 62, supplier: "demo-supplier-01", by: 'demo-stock-user-05', items: 36, estimated: true, freight: null },
    { daysAgo: 48, supplier: "demo-supplier-02", by: 'demo-stock-user-04', items: 9, freight: 60 },
    { daysAgo: 33, supplier: "demo-supplier-03", by: 'demo-stock-user-04', items: 7, freight: 95.4 },
    { daysAgo: 19, supplier: "demo-supplier-04", by: 'demo-stock-user-05', items: 8, freight: null },
    { daysAgo: 8, supplier: "demo-supplier-02", by: 'demo-stock-user-04', items: 6, freight: 48 },
    { daysAgo: 0, supplier: "demo-supplier-03", by: 'demo-stock-user-05', items: 4, pending: true, freight: null, stored: false },
  ]

  plan.forEach((pl, li) => {
    const number = 137 + li
    const code = String(number).padStart(4, '0')
    const id = `lot-${code}`
    const chosen = new Set<string>()
    while (chosen.size < pl.items) chosen.add(pick(variants).key)
    const items = [...chosen].map((key) => {
      const { perfumeId, volumeMl, cost: base } = variants.find((v) => v.key === key)!
      const quantity = pl.estimated ? 1 + Math.floor(r() * 4) : 1 + Math.floor(r() * 3)
      const unit = Math.round(base * (0.9 + r() * 0.2) * 100) / 100
      return { perfumeId, quantity, volumeMl, unitCost: pl.pending ? null : pl.estimated ? Math.round(base / 10) * 10 : unit }
    })
    const at = iso(pl.daysAgo, 9)
    lots.push({
      id,
      number,
      supplierId: pl.supplier,
      date: day(pl.daysAgo),
      invoice: pl.estimated ? null : String(40000 + Math.floor(r() * 9000)),
      freight: pl.freight ?? null,
      costEstimated: !!pl.estimated,
      createdBy: pl.by,
      createdAt: at,
      items,
      labelsPrintedAt: iso(pl.daysAgo, 10),
      // a última compra ainda está sendo guardada: fica pendente
      closedAt: pl.stored === false ? null : iso(pl.daysAgo, 15),
      closedBy: pl.stored === false ? null : pl.by,
    })
    let seq = 0
    items.forEach((it, itemIndex) => {
      const perfume = perfumes.find((p) => p.id === it.perfumeId)!
      for (let k = 0; k < it.quantity; k++) {
        const bcode = `${code}-${String(++seq).padStart(2, '0')}`
        const b: BottleRow = { code: bcode, lotId: id, itemIndex, perfumeId: it.perfumeId, status: 'aguardando_guarda', positionCode: null, opened: false, enteredAt: at, updatedAt: at }
        bottles.push(b)
        mov({ at, kind: 'entrada', bottleCode: bcode, from: null, to: null, userId: pl.by, via: 'senha', reason: null, note: null })
        if (pl.stored === false) continue
        // guarda algumas horas depois
        const gAt = iso(pl.daysAgo, 14)
        const to = placeFor(perfume.brand)
        const who = pl.estimated ? 'demo-stock-user-05' : pick(OPERATORS)
        b.status = 'em_estoque'
        b.positionCode = to
        b.updatedAt = gAt
        mov({ at: gAt, kind: 'guarda', bottleCode: bcode, from: null, to, userId: who, via: 'cartao', reason: null, note: null })
      }
    })
  })

  // saídas dos últimos 60 dias
  const stored = bottles.filter((b) => b.status === 'em_estoque')
  for (const b of stored) {
    const lot = lots.find((l) => l.id === b.lotId)!
    const age = Math.floor((now - Date.parse(lot.createdAt)) / 86_400_000)
    if (age < 2) continue
    const x = r()
    if (x < 0.1 && age > 10) {
      // mudou de lugar
      const at = iso(Math.floor(r() * (age - 1)), 11)
      const to = pick(shelf.filter((c) => c !== b.positionCode && fits(c)))
      if (!to) continue
      used.set(b.positionCode!, (used.get(b.positionCode!) ?? 1) - 1)
      take(to)
      mov({ at, kind: 'movimentacao', bottleCode: b.code, from: b.positionCode, to, userId: pick(OPERATORS), via: 'cartao', reason: null, note: null })
      b.positionCode = to
      b.updatedAt = at
    } else if (x < (age > 30 ? 0.62 : 0.4)) {
      const at = iso(Math.floor(r() * (age - 1)), 9 + Math.floor(r() * 8))
      mov({ at, kind: 'retirada', bottleCode: b.code, from: b.positionCode, to: null, userId: pick([...OPERATORS, 'demo-stock-user-05']), via: 'cartao', reason: null, note: null })
      used.set(b.positionCode!, Math.max(0, (used.get(b.positionCode!) ?? 1) - 1))
      b.status = 'retirado'
      b.positionCode = null
      b.updatedAt = at
    }
  }
  // uma devolução documentada
  const back = bottles.find((b) => b.status === 'retirado')
  if (back) {
    const t = iso(3, 15)
    mov({ at: t, kind: 'devolucao', bottleCode: back.code, from: null, to: 'T1', userId: 'demo-stock-user-05', via: 'cartao', reason: 'retirado por engano', note: 'Um operador leu o código do frasco errado (30 ml em vez de 100 ml). A caixa estava lacrada.' })
    back.status = 'em_estoque'
    back.positionCode = 'T1'
    back.updatedAt = t
  }
  // um extravio aprovado no inventário
  const lost = bottles.find((b) => b.status === 'em_estoque' && b.positionCode === 'CX-03')
  if (lost) {
    const t = iso(5, 17)
    mov({ at: t, kind: 'ajuste', bottleCode: lost.code, from: lost.positionCode, to: null, userId: 'demo-stock-user-05', via: 'cartao', reason: 'Inventário da CX-03: não encontrado', note: null })
    lost.status = 'extraviado'
    lost.positionCode = null
    lost.updatedAt = t
  }

  movements.sort((a, b) => a.at.localeCompare(b.at))
  return { version: DB_VERSION, users, brands, perfumes, suppliers, positions, sections: [...SEED_SECTIONS], lots, bottles, movements, ...seedSupplies(now), session: null, seq: mseq + 1000 }
}
