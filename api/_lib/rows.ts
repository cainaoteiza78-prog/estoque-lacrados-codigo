// Tipos de persistência copiados de src/data/seed.ts; nenhum dado da semente.
import { type Section, type Brand, type Perfume, type Position, type Profile, type Supplier, type MovementKind, type SignInMethod, type BottleStatus, type Supply, type SupplyMoveKind } from './contract.js'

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
