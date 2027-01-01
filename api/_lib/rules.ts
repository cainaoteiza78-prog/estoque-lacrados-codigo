// Regras copiadas de src/data/demo-repo.ts (referência preservada).
// Adaptações: sessão recebida do servidor, horário do servidor, IDs UUID e sequência SQL.
import { randomUUID } from 'node:crypto'
import {
  DELETE_REASON_MIN,
  MAX_VOLUME_ML,
  RuleError,
  SHELF_COLS,
  formatName,
  nameKey,
  matchStoreProducts,
  SHELF_MAX_ROWS,
  type AdjustmentInput,
  type Bottle,
  type BottleDetail,
  type Brand,
  type DeletedLot,
  type InventoryCheck,
  type Lot,
  type LotCostsInput,
  type LotInput,
  type Movement,
  type MovementFilter,
  type Perfume,
  type PerfumeInput,
  type PerfumeRef,
  type Permission,
  type Position,
  type PositionContent,
  type Report,
  type Repository,
  type ReturnInput,
  type Section,
  type Session,
  type StockFilter,
  type StockRow,
  type StoreMatch,
  type StoreProduct,
  type Supplier,
  type Supply,
  type SupplyLine,
  type SupplyMove,
  type SupplyRow,
  variantKey,
} from './contract.js'
import { type SupplyMoveRow, type BottleRow, type DB, type LotRow, type MovementRow } from './rows.js'


export type StockRepository = Omit<Repository, 'mode' | 'getSession' | 'onSessionChange' | 'signInWithCard' | 'signInWithPassword' | 'signOut' | 'identifyCard' | 'listUsers' | 'saveUser' | 'setUserActive' | 'addCard' | 'setCardActive' | 'attachInvoice' | 'getInvoiceFile' | 'removeInvoice'>
export function createRules(db: DB, session: Session, nextLotNumber?: number, catalog?: () => Promise<StoreProduct[]>): StockRepository {
  const storeCatalog = catalog ?? (async () => [])
  const now = () => new Date().toISOString()
  const id = (_prefix: string) => randomUUID()
  const round2 = (n: number) => Math.round(n * 100) / 100
  const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  const me = () => session
  const canCost = () => session.profile.permissions.includes('ver_custo')
  const need = (p: Permission) => {
    if (!session.profile.permissions.includes(p)) throw new RuleError('Você não tem permissão para isso.')
    return session
  }
  // ---------------------------------------------------------------- derivados
  /** o perfume com o volume do frasco (que vem da linha da compra) */
  const perfumeRef = (pid: string, volumeMl: number, tester = false): PerfumeRef => {
    const p = db.perfumes.find((x) => x.id === pid)!
    return { id: p.id, brand: p.brand, name: p.name, volumeMl, tester }
  }
  const itemOf = (b: BottleRow) => db.lots.find((l) => l.id === b.lotId)!.items[b.itemIndex]
  const bottleRef = (b: BottleRow) => perfumeRef(b.perfumeId, itemOf(b).volumeMl, !!itemOf(b).tester)
  const lotBottleCount = (lot: LotRow) => lot.items.reduce((s, i) => s + i.quantity, 0)
  const bottleCostRaw = (lot: LotRow, itemIndex: number): number | null => {
    const u = lot.items[itemIndex].unitCost
    if (u == null) return null
    return round2(u + (lot.freight ?? 0) / lotBottleCount(lot))
  }
  const lotById = (lid: string) => db.lots.find((l) => l.id === lid)!
  const lotCode = (lot: LotRow) => String(lot.number).padStart(4, '0')

  const toBottle = (b: BottleRow): Bottle => {
    const lot = lotById(b.lotId)
    return {
      code: b.code,
      lotId: b.lotId,
      lotCode: lotCode(lot),
      perfume: bottleRef(b),
      status: b.status,
      positionCode: b.positionCode,
      opened: b.opened,
      contentMl: b.contentMl ?? null,
      cost: canCost() ? bottleCostRaw(lot, b.itemIndex) : null,
      costEstimated: lot.costEstimated,
      enteredAt: b.enteredAt,
      updatedAt: b.updatedAt,
    }
  }
  const toMovement = (m: MovementRow): Movement => {
    const b = db.bottles.find((x) => x.code === m.bottleCode)!
    return {
      id: m.id,
      at: m.at,
      kind: m.kind,
      bottleCode: m.bottleCode,
      perfume: bottleRef(b),
      from: m.from,
      to: m.to,
      userId: m.userId,
      userName: db.users.find((u) => u.id === m.userId)?.name ?? '—',
      via: m.via,
      reason: m.reason,
      note: m.note,
    }
  }
  const toLot = (lot: LotRow): Lot => {
    const cost = canCost()
    const code = lotCode(lot)
    let seq = 0
    const bs = db.bottles.filter((b) => b.lotId === lot.id)
    const pending = lot.items.some((i) => i.unitCost == null)
    return {
      id: lot.id,
      code,
      supplierId: lot.supplierId,
      supplierName: db.suppliers.find((s) => s.id === lot.supplierId)?.name ?? '—',
      date: lot.date,
      invoice: lot.invoice,
      invoiceFile: lot.invoiceFile
        ? { name: lot.invoiceFile.name, size: lot.invoiceFile.size, uploadedAt: lot.invoiceFile.uploadedAt, uploadedByName: db.users.find((u) => u.id === lot.invoiceFile!.uploadedBy)?.name ?? '—' }
        : null,
      freight: cost ? lot.freight : null,
      costPending: pending,
      costEstimated: lot.costEstimated,
      bottleCount: bs.length,
      waitingCount: bs.filter((b) => b.status === 'aguardando_guarda').length,
      totalCost: cost && !pending ? round2(lot.items.reduce((s, i) => s + (i.unitCost ?? 0) * i.quantity, 0) + (lot.freight ?? 0)) : null,
      items: lot.items.map((it, idx) => {
        const first = seq + 1
        seq += it.quantity
        const c = (n: number) => `${code}-${String(n).padStart(2, '0')}`
        return {
          perfume: perfumeRef(it.perfumeId, it.volumeMl, !!it.tester),
          quantity: it.quantity,
          contentMl: it.contentMl ?? null,
          unitCost: cost ? it.unitCost : null,
          bottleCost: cost ? bottleCostRaw(lot, idx) : null,
          firstCode: c(first),
          lastCode: c(seq),
        }
      }),
      createdByName: db.users.find((u) => u.id === lot.createdBy)?.name ?? '—',
      createdAt: lot.createdAt,
      status: !lot.labelsPrintedAt ? 'rascunho' : lot.closedAt ? 'finalizada' : 'pendente',
      labelsPrintedAt: lot.labelsPrintedAt,
      closedAt: lot.closedAt,
      closedByName: lot.closedBy ? (db.users.find((u) => u.id === lot.closedBy)?.name ?? '—') : null,
      archivedAt: lot.archivedAt ?? null,
    }
  }
  /** compra finalizada: não se apaga nem se edita, só se arquiva */
  const notFinished = (lot: LotRow, what: string) => {
    if (lot.closedAt) throw new RuleError(`A compra ${lotCode(lot)} está finalizada: não dá para ${what}. Ela só pode ser arquivada.`)
  }
  /** frasco de lote em rascunho: a etiqueta ainda não existe no mundo real */
  const draftCheck = (b: BottleRow) => {
    const lot = lotById(b.lotId)
    if (!lot.labelsPrintedAt) throw new RuleError(`As etiquetas do lote ${lotCode(lot)} ainda não foram impressas. Imprima antes de guardar.`)
  }
  /** valida os dados de uma compra (lançar ou editar) */
  const checkLotInput = (input: LotInput, s: Session) => {
    if (!db.suppliers.some((x) => x.id === input.supplierId && x.active)) throw new RuleError('Escolha um fornecedor da lista.')
    const items = input.items.filter((i) => i.perfumeId && i.quantity > 0)
    if (!items.length) throw new RuleError('Adicione pelo menos um perfume.')
    if (items.some((i) => !Number.isInteger(i.quantity) || i.quantity > 200)) throw new RuleError('Quantidade inválida.')
    for (const i of items) {
      const p = db.perfumes.find((x) => x.id === i.perfumeId)
      if (!p) throw new RuleError('Perfume não encontrado. Confira o cadastro.')
      if (!(Number.isInteger(i.volumeMl) && i.volumeMl > 0 && i.volumeMl <= MAX_VOLUME_ML)) throw new RuleError(`${p.name}: informe o volume do frasco em ml (de 1 a ${MAX_VOLUME_ML}).`)
      if (i.contentMl != null && !(Number.isInteger(i.contentMl) && i.contentMl > 0 && i.contentMl <= i.volumeMl))
        throw new RuleError(`${p.name} ${i.volumeMl} ml: informe quantos ml vieram no frasco (de 1 a ${i.volumeMl}).`)
    }
    if (input.freight != null && !(Number.isFinite(input.freight) && input.freight >= 0)) throw new RuleError('Frete inválido.')
    const cost = s.profile.permissions.includes('ver_custo')
    if (cost && items.some((i) => i.unitCost == null || !Number.isFinite(i.unitCost) || i.unitCost < 0)) throw new RuleError('Informe o custo unitário de todos os itens.')
    // volume cheio = sem marca de aberto
    const content = (i: LotInput['items'][number]) => (i.contentMl != null && i.contentMl < i.volumeMl ? i.contentMl : null)
    return { items: items.map((i) => ({ ...i, contentMl: content(i), tester: !!i.tester })), cost }
  }
  /** cria os frascos (códigos) do lote na ordem dos itens. A entrada só é registrada ao imprimir as etiquetas. */
  const makeBottles = (lot: LotRow) => {
    const code = lotCode(lot)
    let seq = 0
    lot.items.forEach((it, itemIndex) => {
      for (let k = 0; k < it.quantity; k++) {
        const bcode = `${code}-${String(++seq).padStart(2, '0')}`
        const contentMl = it.contentMl ?? null
        db.bottles.push({ code: bcode, lotId: lot.id, itemIndex, perfumeId: it.perfumeId, status: 'aguardando_guarda', positionCode: null, opened: contentMl != null, contentMl, enteredAt: lot.createdAt, updatedAt: lot.createdAt })
      }
    })
  }
  const findBottle = (code: string) => {
    const b = db.bottles.find((x) => x.code === code.trim())
    if (!b) throw new RuleError(`Código ${code} não encontrado.`)
    return b
  }
  const findPosition = (code: string) => {
    const p = db.positions.find((x) => x.code === code && x.active)
    if (!p) throw new RuleError(`Posição ${code} não existe.`)
    return p
  }
  /** quantos frascos estão hoje numa posição */
  const countAt = (code: string) => db.bottles.filter((b) => b.status === 'em_estoque' && b.positionCode === code).length
  const record = (m: Omit<MovementRow, 'id' | 'at' | 'userId' | 'via'>, s: Session) => {
    const row: MovementRow = { id: id('m'), at: now(), userId: s.profile.id, via: s.method, ...m }
    db.movements.push(row)
    return row
  }
  // ---------------------------------------------------------------- insumos
  const supplies = () => db.supplies!
  const supplyMoves = () => db.supplyMoves!
  const findSupply = (sid: string) => {
    const x = supplies().find((y) => y.id === sid && y.active)
    if (!x) throw new RuleError('Insumo não encontrado.')
    return x
  }
  const supplyBalance = (sid: string) => supplyMoves().filter((m) => m.supplyId === sid).at(-1)?.balanceAfter ?? 0
  /** junta linhas do mesmo insumo e confere as quantidades */
  const checkLines = (lines: SupplyLine[]) => {
    if (!lines.length) throw new RuleError('Bipe pelo menos um pacote.')
    const sum = new Map<string, number>()
    for (const l of lines) {
      const x = findSupply(l.supplyId)
      if (!(Number.isInteger(l.units) && l.units >= 1)) throw new RuleError(`${x.name}: informe quantas unidades (número inteiro, 1 ou mais).`)
      sum.set(l.supplyId, (sum.get(l.supplyId) ?? 0) + l.units)
    }
    return [...sum].map(([supplyId, units]) => ({ supplyId, units }))
  }
  const recordSupply = (kind: SupplyMoveRow['kind'], supplyId: string, units: number, balanceAfter: number, note: string | null, s: Session) => {
    const row: SupplyMoveRow = { id: id('im'), at: now(), kind, supplyId, units, balanceAfter, userId: s.profile.id, via: s.method, note }
    supplyMoves().push(row)
    return row
  }
  const toSupplyMove = (m: SupplyMoveRow): SupplyMove => ({
    ...m,
    supplyName: supplies().find((x) => x.id === m.supplyId)?.name ?? '—',
    userName: db.users.find((u) => u.id === m.userId)?.name ?? '—',
  })

  const present = (b: BottleRow) => b.status === 'em_estoque' || b.status === 'aguardando_guarda'
  /** nome de posição válido e livre (inclusive entre as desativadas: a etiqueta seria a mesma) */
  const checkPositionCode = (code: string, selfId?: string) => {
    if (!/^[A-Z0-9]+(-[A-Z0-9]+)?$/.test(code) || code.length > 8) throw new RuleError('Use até 8 letras e números, com no máximo um hífen (ex.: 1A, T3, CX-04).')
    const other = db.positions.find((x) => x.id !== selfId && (x.code === code || x.code.replace('-', '') === code.replace('-', '')))
    if (other)
      throw new RuleError(
        other.code === code
          ? `Já existe a posição ${code}${other.active ? '' : ' (desativada)'}.`
          : `Já existe a posição ${other.code}, com nome parecido (a etiqueta ficaria igual).`,
      )
  }
  /** nicho: linha e coluna dentro do desenho, e o nome é a coordenada */
  const checkCell = (row: number | null, col: number | null, code: string) => {
    if (!(Number.isInteger(row) && row! >= 1 && row! <= SHELF_MAX_ROWS)) throw new RuleError(`Escolha a linha (de 1 a ${SHELF_MAX_ROWS}).`)
    if (!(Number.isInteger(col) && col! >= 1 && col! <= SHELF_COLS.length)) throw new RuleError(`Escolha a coluna (de A a ${SHELF_COLS.at(-1)}).`)
    if (code !== `${row}${SHELF_COLS[col! - 1]}`) throw new RuleError('O nome do nicho é a coordenada (linha + coluna).')
  }


  return {
    async listStock(filter: StockFilter = {}) {
      need('buscar')

      const cost = canCost()
      const q = norm(filter.q ?? '').trim()
      const rows: StockRow[] = []
      // cada volume do mesmo perfume é uma linha
      const groups = new Map<string, BottleRow[]>()
      db.bottles.forEach((b) => {
        const k = variantKey(bottleRef(b))
        groups.set(k, [...(groups.get(k) ?? []), b])
      })
      for (const bs of groups.values()) {
        const ref = bottleRef(bs[0])
        const p = db.perfumes.find((x) => x.id === ref.id)!
        if (filter.brand && p.brand !== filter.brand) continue
        const here = bs.filter(present)
        if (q) {
          const hay = norm(`${p.brand} ${p.name} ${ref.tester ? 'tester ' : ''}${ref.volumeMl}ml`)
          const words = q.split(/\s+/)
          const codeHit = bs.some((b) => b.code.startsWith(q))
          if (!codeHit && !words.every((w) => hay.includes(w))) continue
        }
        if (filter.positionCode && !here.some((b) => b.positionCode === filter.positionCode)) continue
        if (!here.length && !filter.includeEmpty) continue
        // perfume desativado continua aparecendo enquanto tiver frasco guardado
        if (!p.active && !here.length) continue
        const byPos = new Map<string, number>()
        here.forEach((b) => b.positionCode && byPos.set(b.positionCode, (byPos.get(b.positionCode) ?? 0) + 1))
        const costs = here.map((b) => bottleCostRaw(lotById(b.lotId), b.itemIndex)).filter((c): c is number => c != null)
        const last = db.movements.filter((m) => bs.some((b) => b.code === m.bottleCode)).at(-1)
        rows.push({
          perfume: ref,
          total: here.length,
          waiting: here.filter((b) => b.status === 'aguardando_guarda').length,
          byPosition: [...byPos].map(([code, count]) => ({ code, count })).sort((a, b) => b.count - a.count || a.code.localeCompare(b.code)),
          avgCost: cost && costs.length ? round2(costs.reduce((s, c) => s + c, 0) / costs.length) : null,
          value: cost ? round2(costs.reduce((s, c) => s + c, 0)) : null,
          lastMoveAt: last?.at ?? null,
        })
      }
      return rows.sort((a, b) => a.perfume.brand.localeCompare(b.perfume.brand) || a.perfume.name.localeCompare(b.perfume.name) || a.perfume.volumeMl - b.perfume.volumeMl || Number(a.perfume.tester) - Number(b.perfume.tester))
    },

    async getBottle(code): Promise<BottleDetail | null> {
      need('buscar')

      const b = db.bottles.find((x) => x.code === code.trim())
      if (!b) return null
      const lot = lotById(b.lotId)
      const hist = db.movements.filter((m) => m.bottleCode === b.code).map(toMovement)
      const canHist = me().profile.permissions.includes('historico')
      return {
        bottle: toBottle(b),
        lotStatus: toLot(lot).status,
        supplierName: db.suppliers.find((s) => s.id === lot.supplierId)?.name ?? '—',
        invoice: lot.invoice,
        history: (canHist ? hist : hist.slice(-3)).reverse(),
      }
    },

    async listPositions() {

      return structuredClone(db.positions)
    },
    async getMap(): Promise<PositionContent[]> {
      need('buscar')

      return db.positions
        .filter((p) => p.active)
        .map((position) => ({
          position: structuredClone(position),
          bottles: db.bottles.filter((b) => b.status === 'em_estoque' && b.positionCode === position.code).map(toBottle),
        }))
    },
    async listWaiting() {
      need('buscar')

      return db.bottles.filter((b) => b.status === 'aguardando_guarda').map(toBottle)
    },

    async storeBottles(codes, positionCode) {
      const s = need('guardar')

      const pos = findPosition(positionCode)
      const rows = [...new Set(codes.map((c) => c.trim()))].map(findBottle)
      for (const b of rows) {
        if (b.status === 'retirado') throw new RuleError(`${b.code} foi retirado. Para voltar ao estoque, o gestor faz a devolução.`)
        if (b.status === 'extraviado') throw new RuleError(`${b.code} está marcado como extraviado. Use o inventário para corrigir.`)
        draftCheck(b)
      }
      // lotação: o que já está lá + o que está chegando não pode passar da capacidade
      const chegando = rows.filter((b) => !(b.status === 'em_estoque' && b.positionCode === pos.code)).length
      const ocupado = countAt(pos.code)
      if (ocupado + chegando > pos.capacity) {
        const livre = Math.max(0, pos.capacity - ocupado)
        throw new RuleError(
          livre === 0
            ? `${pos.code} está cheia (${ocupado} de ${pos.capacity} frascos). Escolha outra posição.`
            : `Em ${pos.code} cabe${livre === 1 ? '' : 'm'} só mais ${livre} ${livre === 1 ? 'frasco' : 'frascos'} (${ocupado} de ${pos.capacity} ocupados).`,
        )
      }
      const out: MovementRow[] = []
      for (const b of rows) {
        if (b.status === 'em_estoque' && b.positionCode === pos.code) continue
        const kind = b.status === 'aguardando_guarda' ? 'guarda' : 'movimentacao'
        out.push(record({ kind, bottleCode: b.code, from: b.positionCode, to: pos.code, reason: null, note: null }, s))
        b.status = 'em_estoque'
        b.positionCode = pos.code
        b.updatedAt = now()
      }

      return out.map(toMovement)
    },

    async withdrawBottles(codes) {
      const s = need('retirar')

      const rows = [...new Set(codes.map((c) => c.trim()))].map(findBottle)
      for (const b of rows) {
        if (!present(b)) throw new RuleError(`${b.code} já está fora do estoque (${b.status === 'retirado' ? 'retirado' : 'extraviado'}).`)
        draftCheck(b)
      }
      const out = rows.map((b) => {
        const m = record({ kind: 'retirada', bottleCode: b.code, from: b.positionCode, to: null, reason: null, note: null }, s)
        b.status = 'retirado'
        b.positionCode = null
        b.updatedAt = now()
        return m
      })

      return out.map(toMovement)
    },

    async returnBottle(input: ReturnInput) {
      const s = need('devolver')

      const b = findBottle(input.code)
      if (b.status !== 'retirado') throw new RuleError('Só dá para devolver um frasco que foi retirado.')
      if (input.note.trim().length < 10) throw new RuleError('Explique em pelo menos 10 caracteres por que o frasco está voltando.')
      const pos = findPosition(input.positionCode)
      const ocupado = countAt(pos.code)
      if (ocupado >= pos.capacity) throw new RuleError(`${pos.code} está cheia (${ocupado} de ${pos.capacity} frascos). Escolha outra posição.`)
      // volta direto para a prateleira: não passa por "aguardando guarda"
      const m = record({ kind: 'devolucao', bottleCode: b.code, from: null, to: pos.code, reason: input.reason, note: input.note.trim() }, s)
      b.status = 'em_estoque'
      b.positionCode = pos.code
      b.opened = b.opened || input.opened
      b.updatedAt = now()

      return toMovement(m)
    },

    async listLots() {
      need('buscar')

      return [...db.lots].reverse().map(toLot)
    },
    async getLot(lid) {
      need('buscar')

      const l = db.lots.find((x) => x.id === lid)
      return l ? toLot(l) : null
    },
    async listLotBottles(lid) {
      need('buscar')
      return db.bottles.filter((b) => b.lotId === lid).map(toBottle)
    },
    async createLot(input: LotInput) {
      const s = need('compras')

      const { items, cost } = checkLotInput(input, s)
      // número de compra apagada não volta: a etiqueta dela pode ter sido impressa
      const number = nextLotNumber!
      const lot: LotRow = {
        id: `lot-${String(number).padStart(4, '0')}`,
        number,
        supplierId: input.supplierId,
        date: input.date,
        invoice: input.invoice?.trim() || null,
        // sem `ver_custo` não se informa custo nem frete: fica pendente para o ADM
        freight: cost ? input.freight : null,
        costEstimated: cost ? input.costEstimated : false,
        createdBy: s.profile.id,
        createdAt: now(),
        items: items.map((i) => ({ perfumeId: i.perfumeId, quantity: i.quantity, volumeMl: i.volumeMl, contentMl: i.contentMl, ...(i.tester ? { tester: true } : {}), unitCost: cost ? round2(i.unitCost!) : null })),
        labelsPrintedAt: null,
        closedAt: null,
        closedBy: null,
      }
      db.lots.push(lot)
      makeBottles(lot)

      return toLot(lot)
    },
    async updateLot(lid, input: LotInput) {
      const s = need('compras')

      const lot = db.lots.find((l) => l.id === lid)
      if (!lot) throw new RuleError('Lote não encontrado.')
      if (lot.labelsPrintedAt) throw new RuleError(`As etiquetas do lote ${lotCode(lot)} já foram impressas. A compra não pode mais ser editada.`)
      const mine = db.bottles.filter((b) => b.lotId === lot.id)
      if (mine.some((b) => b.status !== 'aguardando_guarda')) throw new RuleError('Algum frasco deste lote já foi movimentado. A compra não pode mais ser editada.')
      const { items, cost } = checkLotInput(input, s)
      // quem não vê custo não apaga o que o ADM já informou: mantém o custo do mesmo perfume
      const oldCost = new Map(lot.items.map((i) => [`${i.perfumeId}@${i.volumeMl}@${!!i.tester}`, i.unitCost]))
      lot.supplierId = input.supplierId
      lot.date = input.date
      lot.invoice = input.invoice?.trim() || null
      if (cost) {
        lot.freight = input.freight
        lot.costEstimated = input.costEstimated
      }
      lot.items = items.map((i) => ({ perfumeId: i.perfumeId, quantity: i.quantity, volumeMl: i.volumeMl, contentMl: i.contentMl, ...(i.tester ? { tester: true } : {}), unitCost: cost ? round2(i.unitCost!) : (oldCost.get(`${i.perfumeId}@${i.volumeMl}@${!!i.tester}`) ?? null) }))
      // os códigos nunca saíram numa etiqueta (e ainda não têm movimentação): refaz do zero
      db.bottles = db.bottles.filter((b) => b.lotId !== lot.id)
      makeBottles(lot)

      return toLot(lot)
    },
    async markLabelsPrinted(lid) {
      const s = need('compras')

      const lot = db.lots.find((l) => l.id === lid)
      if (!lot) throw new RuleError('Lote não encontrado.')
      if (!lot.labelsPrintedAt) {
        lot.labelsPrintedAt = now()
        // a etiqueta passou a existir: é aqui que cada frasco ganha o registro de entrada
        db.bottles.filter((b) => b.lotId === lot.id).forEach((b) => record({ kind: 'entrada', bottleCode: b.code, from: null, to: null, reason: null, note: null }, s))

      }
      return toLot(lot)
    },
    async finishLot(lid) {
      const s = need('compras')

      const lot = db.lots.find((l) => l.id === lid)
      if (!lot) throw new RuleError('Lote não encontrado.')
      if (lot.closedAt) return toLot(lot)
      if (!lot.labelsPrintedAt) throw new RuleError('Imprima as etiquetas e guarde os frascos antes de finalizar a compra.')
      const waiting = db.bottles.filter((b) => b.lotId === lot.id && b.status === 'aguardando_guarda').length
      if (waiting) throw new RuleError(`Ainda ${waiting === 1 ? 'falta guardar 1 frasco' : `faltam guardar ${waiting} frascos`} deste lote. A compra fica pendente até todos estarem numa posição.`)
      lot.closedAt = now()
      lot.closedBy = s.profile.id

      return toLot(lot)
    },
    async deleteLot(lid, reason) {
      const s = need('compras')

      const lot = db.lots.find((l) => l.id === lid)
      if (!lot) throw new RuleError('Lote não encontrado.')
      notFinished(lot, 'apagar')
      const why = reason.trim().replace(/\s+/g, ' ')
      if (why.length < DELETE_REASON_MIN) throw new RuleError('Explique por que a compra está sendo apagada.')
      const mine = new Set(db.bottles.filter((b) => b.lotId === lot.id).map((b) => b.code))
      db.deletedLots = [
        ...(db.deletedLots ?? []),
        { number: lot.number, supplierId: lot.supplierId, date: lot.date, bottleCount: mine.size, createdBy: lot.createdBy, deletedAt: now(), deletedBy: s.profile.id, reason: why },
      ]
      db.lots = db.lots.filter((l) => l.id !== lot.id)
      db.bottles = db.bottles.filter((b) => !mine.has(b.code))
      db.movements = db.movements.filter((m) => !mine.has(m.bottleCode))

    },
    async listDeletedLots(): Promise<DeletedLot[]> {
      need('compras')

      const name = (uid: string) => db.users.find((u) => u.id === uid)?.name ?? '—'
      return [...(db.deletedLots ?? [])].reverse().map((d) => ({
        code: String(d.number).padStart(4, '0'),
        supplierName: db.suppliers.find((x) => x.id === d.supplierId)?.name ?? '—',
        date: d.date,
        bottleCount: d.bottleCount,
        createdByName: name(d.createdBy),
        deletedAt: d.deletedAt,
        deletedByName: name(d.deletedBy),
        reason: d.reason,
      }))
    },
    async setLotArchived(lid, archived) {
      const s = need('compras')

      const lot = db.lots.find((l) => l.id === lid)
      if (!lot) throw new RuleError('Lote não encontrado.')
      if (!lot.closedAt) throw new RuleError('Só compra finalizada pode ser arquivada.')
      lot.archivedAt = archived ? now() : null
      lot.archivedBy = archived ? s.profile.id : null

      return toLot(lot)
    },
    async setLotCosts(lid, input: LotCostsInput) {
      const s = need('ver_custo')

      const lot = db.lots.find((l) => l.id === lid)
      if (!lot) throw new RuleError('Lote não encontrado.')
      // finalizada não se edita; o custo que ficou pendente ainda pode ser completado
      if (lot.closedAt && !lot.items.some((i) => i.unitCost == null)) notFinished(lot, 'corrigir os custos')
      if (input.unitCosts.length !== lot.items.length || input.unitCosts.some((c) => !(Number.isFinite(c) && c >= 0))) throw new RuleError('Informe o custo de todos os itens.')
      if (input.freight != null && !(Number.isFinite(input.freight) && input.freight >= 0)) throw new RuleError('Frete inválido.')
      lot.costRevisions = [
        ...(lot.costRevisions ?? []),
        {
          at: now(),
          userId: s.profile.id,
          before: { unitCosts: lot.items.map((i) => i.unitCost), freight: lot.freight, costEstimated: lot.costEstimated },
          after: { unitCosts: input.unitCosts.map(round2), freight: input.freight, costEstimated: input.costEstimated },
        },
      ]
      lot.items.forEach((it, i) => (it.unitCost = round2(input.unitCosts[i])))
      lot.freight = input.freight
      lot.costEstimated = input.costEstimated

      return toLot(lot)
    },

    async checkPosition(positionCode, scanned): Promise<InventoryCheck> {
      need('inventario')

      findPosition(positionCode)
      const set = new Set(scanned.map((c) => c.trim()))
      const expected = db.bottles.filter((b) => b.status === 'em_estoque' && b.positionCode === positionCode)
      const unknown = [...set].filter((c) => !db.bottles.some((b) => b.code === c))
      return {
        positionCode,
        ok: expected.filter((b) => set.has(b.code)).map(toBottle),
        missing: expected.filter((b) => !set.has(b.code)).map(toBottle),
        extra: db.bottles.filter((b) => set.has(b.code) && !(b.status === 'em_estoque' && b.positionCode === positionCode)).map(toBottle),
        unknown,
      }
    },
    async applyAdjustments(positionCode, adjustments: AdjustmentInput[], reason) {
      const s = need('inventario')

      if (reason.trim().length < 5) throw new RuleError('O motivo do ajuste é obrigatório.')
      findPosition(positionCode)
      const unique = [...new Map(adjustments.map((a) => [a.code.trim(), a])).values()]
      const rows = unique.map((a) => ({ a, b: findBottle(a.code) }))
      // valida tudo antes de gravar: ou entram todos os ajustes, ou nenhum
      for (const { a, b } of rows) {
        if (a.action === 'extraviado' && !(b.status === 'em_estoque' && b.positionCode === positionCode)) throw new RuleError(`${b.code} não estava nesta posição.`)
        if (a.action === 'trazer_para_ca' && b.status === 'retirado') throw new RuleError(`${b.code} consta como retirado. Registre a devolução antes (Devolver ao estoque).`)
        if (a.action === 'trazer_para_ca') draftCheck(b)
      }
      const out = rows.map(({ a, b }) => {
        if (a.action === 'extraviado') {
          const m = record({ kind: 'ajuste', bottleCode: b.code, from: positionCode, to: null, reason: reason.trim(), note: 'Marcado como extraviado' }, s)
          b.status = 'extraviado'
          b.positionCode = null
          b.updatedAt = now()
          return m
        }
        const m = record({ kind: 'ajuste', bottleCode: b.code, from: b.positionCode, to: positionCode, reason: reason.trim(), note: `Encontrado aqui (antes: ${b.status === 'em_estoque' ? b.positionCode : b.status.replace('_', ' ')})` }, s)
        b.status = 'em_estoque'
        b.positionCode = positionCode
        b.updatedAt = now()
        return m
      })

      return out.map(toMovement)
    },

    async listMovements(filter: MovementFilter = {}) {
      need('historico')

      const q = norm(filter.q ?? '').trim()
      return db.movements
        .filter((m) => {
          if (filter.userId && m.userId !== filter.userId) return false
          if (filter.kind && m.kind !== filter.kind) return false
          if (filter.period) {
            const d = new Date(Date.parse(m.at) - 3 * 3_600_000).toISOString().slice(0, 10)
            if (d < filter.period.from || d > filter.period.to) return false
          }
          const b = db.bottles.find((x) => x.code === m.bottleCode)!
          if (filter.perfumeId && b.perfumeId !== filter.perfumeId) return false
          if (q) {
            const p = bottleRef(b)
            if (!norm(`${m.bottleCode} ${p.brand} ${p.name}${p.tester ? ' tester' : ''}`).includes(q)) return false
          }
          return true
        })
        .reverse()
        .map(toMovement)
    },

    async getReport(period, idleDays): Promise<Report> {
      need('historico')

      const cost = canCost()
      const inPeriod = (at: string) => {
        const d = new Date(Date.parse(at) - 3 * 3_600_000).toISOString().slice(0, 10)
        return d >= period.from && d <= period.to
      }
      const ms = db.movements.filter((m) => inPeriod(m.at))
      const here = db.bottles.filter(present)
      const stored = db.bottles.filter((b) => b.status === 'em_estoque')
      const byUser = new Map<string, { withdrawals: number; moves: number }>()
      ms.forEach((m) => {
        const e = byUser.get(m.userId) ?? { withdrawals: 0, moves: 0 }
        if (m.kind === 'retirada') e.withdrawals++
        if (m.kind === 'guarda' || m.kind === 'movimentacao') e.moves++
        byUser.set(m.userId, e)
      })
      // giro por perfume + volume
      const byPerfume = new Map<string, { ref: PerfumeRef; n: number }>()
      ms.filter((m) => m.kind === 'retirada').forEach((m) => {
        const ref = bottleRef(db.bottles.find((b) => b.code === m.bottleCode)!)
        const k = variantKey(ref)
        byPerfume.set(k, { ref, n: (byPerfume.get(k)?.n ?? 0) + 1 })
      })
      const limit = Date.now() - idleDays * 86_400_000
      return {
        period,
        bottlesInStock: here.length,
        perfumesInStock: new Set(here.map((b) => b.perfumeId)).size,
        waiting: here.length - stored.length,
        stockValue: cost ? round2(here.reduce((s, b) => s + (bottleCostRaw(lotById(b.lotId), b.itemIndex) ?? 0), 0)) : null,
        withdrawals: ms.filter((m) => m.kind === 'retirada').length,
        entries: ms.filter((m) => m.kind === 'entrada').length,
        byUser: [...byUser]
          .map(([userId, v]) => ({ userId, name: db.users.find((u) => u.id === userId)?.name ?? '—', ...v }))
          .sort((a, b) => b.withdrawals - a.withdrawals || b.moves - a.moves),
        byPerfume: [...byPerfume]
          .map(([k, { ref, n }]) => ({ perfume: ref, withdrawals: n, inStock: here.filter((b) => variantKey(bottleRef(b)) === k).length }))
          .sort((a, b) => b.withdrawals - a.withdrawals)
          .slice(0, 12),
        idle: stored
          .filter((b) => Date.parse(b.updatedAt) < limit)
          .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))
          .map(toBottle),
        idleDays,
        byLot: [...db.lots].reverse().map((l) => {
          const lot = toLot(l)
          return {
            lotCode: lot.code,
            supplierName: lot.supplierName,
            date: lot.date,
            bottles: lot.bottleCount,
            left: db.bottles.filter((b) => b.lotId === l.id && present(b)).length,
            totalCost: lot.totalCost,
          }
        }),
      }
    },

    async listPerfumes() {

      return structuredClone(db.perfumes).sort((a, b) => a.brand.localeCompare(b.brand) || a.name.localeCompare(b.name))
    },
    async listBrands() {

      return structuredClone(db.brands).sort((a, b) => a.name.localeCompare(b.name))
    },
    async saveBrand(b) {
      need('cadastros')

      const name = formatName(b.name)
      if (!nameKey(name)) throw new RuleError('Informe o nome da marca.')
      const same = db.brands.find((x) => x.id !== b.id && nameKey(x.name) === nameKey(name))
      if (same) throw new RuleError(`Essa marca já está cadastrada como ${same.name}.`)
      const row: Brand = { id: b.id ?? id('b'), name, active: b.active }
      const i = db.brands.findIndex((x) => x.id === row.id)
      if (i >= 0) db.brands[i] = row
      else db.brands.push(row)
      // o nome da marca aparece em cada perfume dela
      db.perfumes.forEach((p) => p.brandId === row.id && (p.brand = row.name))

      return structuredClone(row)
    },
    async savePerfume(p: PerfumeInput) {
      need('cadastros')

      const brand = db.brands.find((x) => x.id === p.brandId)
      if (!brand) throw new RuleError('Escolha a marca do perfume.')
      const old = db.perfumes.find((x) => x.id === p.id)
      // marca desativada não recebe perfume novo (quem já era dela continua)
      if (!brand.active && old?.brandId !== brand.id) throw new RuleError(`A marca ${brand.name} está desativada.`)
      if (!nameKey(p.name)) throw new RuleError('Informe o nome do perfume.')
      const name = formatName(p.name)
      const dup = db.perfumes.find((x) => x.id !== p.id && x.brandId === brand.id && nameKey(x.name) === nameKey(name))
      if (dup) throw new RuleError(`Esse perfume já está cadastrado: ${brand.name} ${dup.name}.`)
      const row: Perfume = { id: p.id ?? id('p'), brandId: brand.id, brand: brand.name, name, active: p.active }
      // o vínculo com a loja não vem do formulário: continua o mesmo
      if (old?.store) row.store = old.store
      const i = db.perfumes.findIndex((x) => x.id === row.id)
      if (i >= 0) db.perfumes[i] = row
      else db.perfumes.push(row)

      return structuredClone(row)
    },
    async removePerfume(pid) {
      need('cadastros')

      const p = db.perfumes.find((x) => x.id === pid)
      if (!p) throw new RuleError('Perfume não encontrado.')
      const lots = db.lots.filter((l) => l.items.some((i) => i.perfumeId === pid))
      if (lots.length)
        throw new RuleError(
          `${p.name} está ${lots.length === 1 ? `na compra ${lotCode(lots[0])}` : `em ${lots.length} compras (${lots.slice(0, 3).map(lotCode).join(', ')}${lots.length > 3 ? '…' : ''})`}. Para parar de usar, desative em vez de apagar.`,
        )
      db.perfumes = db.perfumes.filter((x) => x.id !== pid)

    },
    async listStoreMatches(pid, text = '') {
      need('cadastros')
      const p = db.perfumes.find((x) => x.id === pid)
      if (!p) throw new RuleError('Perfume não encontrado.')
      const found = matchStoreProducts(p, await storeCatalog(), text)
      return found.map((product): StoreMatch => {
        const other = db.perfumes.find((x) => x.id !== pid && x.store?.productId === product.id)
        return { product: structuredClone(product), linkedTo: other ? `${other.brand} ${other.name}` : null }
      })
    },
    async linkStore(pid, productId) {
      const s = need('cadastros')

      const p = db.perfumes.find((x) => x.id === pid)
      if (!p) throw new RuleError('Perfume não encontrado.')
      if (productId === null) {
        delete p.store

        return structuredClone(p)
      }
      const product = (await storeCatalog()).find((x) => x.id === productId)
      if (!product) throw new RuleError('Esse produto não está mais na loja.')
      const other = db.perfumes.find((x) => x.id !== pid && x.store?.productId === productId)
      if (other) throw new RuleError(`Esse produto da loja já está ligado a ${other.brand} ${other.name}.`)
      p.store = { productId, name: product.name, variants: structuredClone(product.variants), linkedAt: now(), linkedBy: s.profile.id }

      return structuredClone(p)
    },
    async removeBrand(bid) {
      need('cadastros')

      const b = db.brands.find((x) => x.id === bid)
      if (!b) throw new RuleError('Marca não encontrada.')
      const n = db.perfumes.filter((p) => p.brandId === bid).length
      if (n) throw new RuleError(`A marca ${b.name} tem ${n === 1 ? '1 perfume cadastrado' : `${n} perfumes cadastrados`}. Apague ${n === 1 ? 'o perfume' : 'os perfumes'} antes, ou desative a marca.`)
      db.brands = db.brands.filter((x) => x.id !== bid)

    },
    async listSuppliers() {

      return structuredClone(db.suppliers)
    },
    async saveSupplier(sup) {
      need('cadastros')

      if (!sup.name.trim()) throw new RuleError('Informe o nome.')
      if (db.suppliers.some((x) => x.id !== sup.id && norm(x.name) === norm(sup.name))) throw new RuleError('Fornecedor já cadastrado.')
      const row: Supplier = { ...sup, name: sup.name.trim(), id: sup.id ?? id('s') }
      const i = db.suppliers.findIndex((x) => x.id === row.id)
      if (i >= 0) db.suppliers[i] = row
      else db.suppliers.push(row)

      return structuredClone(row)
    },
    async removeSupplier(sid) {
      need('cadastros')

      const sup = db.suppliers.find((x) => x.id === sid)
      if (!sup) throw new RuleError('Fornecedor não encontrado.')
      const lots = db.lots.filter((l) => l.supplierId === sid)
      if (lots.length) throw new RuleError(`${sup.name} está ${lots.length === 1 ? `na compra ${lotCode(lots[0])}` : `em ${lots.length} compras`}. Para parar de usar, desative em vez de apagar.`)
      db.suppliers = db.suppliers.filter((x) => x.id !== sid)

    },
    async savePosition(pos) {
      need('cadastros')

      const code = pos.code.trim().toUpperCase()
      checkPositionCode(code, pos.id)
      if (pos.kind === 'nicho') checkCell(pos.row, pos.col, code)
      else if (!db.sections.some((x) => x.id === pos.sectionId)) throw new RuleError('Escolha a seção da posição.')
      const old = db.positions.find((x) => x.id === pos.id)
      if (old && old.code !== code) throw new RuleError('Para mudar o nome ou o lugar, use Mover (a posição ganha um código de barras novo).')
      if (old && !pos.active && db.bottles.some((b) => b.status === 'em_estoque' && b.positionCode === code)) throw new RuleError('Esvazie a posição antes de desativar.')
      const capacity = Math.floor(Number(pos.capacity))
      if (!Number.isFinite(capacity) || capacity < 1 || capacity > 999) throw new RuleError('Informe quantos frascos cabem na posição (de 1 a 999).')
      const dentro = old ? countAt(code) : 0
      if (capacity < dentro) throw new RuleError(`Já há ${dentro} frascos em ${code}. Tire frascos de lá antes de baixar a lotação para ${capacity}.`)
      const row: Position = { ...pos, code, capacity, sectionId: pos.kind === 'nicho' ? null : pos.sectionId, note: pos.note?.trim() || null, id: pos.id ?? id('pos') }
      const i = db.positions.findIndex((x) => x.id === row.id)
      if (i >= 0) db.positions[i] = row
      else db.positions.push(row)

      return structuredClone(row)
    },
    async movePosition(pid, input) {
      const s = need('cadastros')

      const pos = db.positions.find((x) => x.id === pid)
      if (!pos) throw new RuleError('Posição não encontrada.')
      const nicho = pos.kind === 'nicho'
      const code = nicho ? `${input.row}${SHELF_COLS[(input.col ?? 0) - 1] ?? ''}` : input.code.trim().toUpperCase()
      if (nicho) checkCell(input.row, input.col, code)
      checkPositionCode(code, pos.id)
      const note = nicho ? pos.note : input.note?.trim() || null
      const old = pos.code
      if (code === old && note === pos.note) throw new RuleError('Nada mudou: escolha o lugar novo.')
      if (code !== old) {
        // os frascos vão junto com o espaço: cada um registra a troca de nome
        for (const b of db.bottles.filter((x) => x.status === 'em_estoque' && x.positionCode === old)) {
          record({ kind: 'movimentacao', bottleCode: b.code, from: old, to: code, reason: 'Posição mudou de lugar', note: `${old} passou a ser ${code}` }, s)
          b.positionCode = code
          b.updatedAt = now()
        }
      }
      pos.code = code
      pos.row = nicho ? input.row : null
      pos.col = nicho ? input.col : null
      pos.note = note

      return structuredClone(pos)
    },
    async listSections() {

      return structuredClone(db.sections).sort((a, b) => a.order - b.order)
    },
    async saveSection(input) {
      need('cadastros')

      const name = input.name.replace(/\s+/g, ' ').trim()
      if (!name) throw new RuleError('Informe o nome da seção.')
      if (db.sections.some((x) => x.id !== input.id && norm(x.name) === norm(name))) throw new RuleError(`Já existe a seção ${name}.`)
      const old = db.sections.find((x) => x.id === input.id)
      if (old) {
        old.name = name

        return structuredClone(old)
      }
      const orders = db.sections.map((x) => x.order)
      // acima = no topo de tudo; abaixo = embaixo de tudo
      const order = input.place === 'acima' ? Math.min(0, ...orders) - 1 : Math.max(0, ...orders) + 1
      const row: Section = { id: id('sec'), name, order }
      db.sections.push(row)

      return structuredClone(row)
    },
    async moveSection(sid, dir) {
      need('cadastros')

      // a pilha do desenho, com a prateleira no meio (order 0)
      const SHELF = '__prateleira__'
      const stack = [...db.sections.filter((x) => x.order < 0).sort((a, b) => a.order - b.order).map((x) => x.id), SHELF, ...db.sections.filter((x) => x.order > 0).sort((a, b) => a.order - b.order).map((x) => x.id)]
      const i = stack.indexOf(sid)
      if (i < 0) throw new RuleError('Seção não encontrada.')
      const j = i + dir
      if (j < 0 || j >= stack.length) return structuredClone(db.sections).sort((a, b) => a.order - b.order)
      ;[stack[i], stack[j]] = [stack[j], stack[i]]
      const shelfAt = stack.indexOf(SHELF)
      stack.forEach((x, k) => {
        const sec = db.sections.find((y) => y.id === x)
        if (sec) sec.order = k - shelfAt
      })

      return structuredClone(db.sections).sort((a, b) => a.order - b.order)
    },
    async removeSection(sid) {
      need('cadastros')

      const sec = db.sections.find((x) => x.id === sid)
      if (!sec) throw new RuleError('Seção não encontrada.')
      const n = db.positions.filter((p) => p.sectionId === sid).length
      if (n) throw new RuleError(`A seção ${sec.name} tem ${n === 1 ? '1 posição' : `${n} posições`}. Apague ${n === 1 ? 'a posição' : 'as posições'} antes.`)
      db.sections = db.sections.filter((x) => x.id !== sid)

    },
    async removePosition(pid) {
      need('cadastros')

      const pos = db.positions.find((x) => x.id === pid)
      if (!pos) throw new RuleError('Posição não encontrada.')
      const dentro = countAt(pos.code)
      if (dentro) throw new RuleError(`Há ${dentro === 1 ? '1 frasco' : `${dentro} frascos`} em ${pos.code}. Guarde em outra posição antes de apagar.`)
      db.positions = db.positions.filter((x) => x.id !== pid)

    },

    // ---------------------------------------------------------------- insumos
    async listSupplies() {
      need('buscar')

      return supplies()
        .filter((x) => x.active)
        .map((x): SupplyRow => {
          const last = supplyMoves().filter((m) => m.supplyId === x.id).at(-1)
          return { supply: { ...x }, units: supplyBalance(x.id), lastMoveAt: last?.at ?? null }
        })
    },

    async saveSupply(input) {
      need('cadastros')

      const name = formatName(input.name)
      const code = input.code.trim().toUpperCase()
      if (!name) throw new RuleError('Informe o nome do insumo.')
      if (!(Number.isInteger(input.packSize) && input.packSize >= 1 && input.packSize <= 100_000)) throw new RuleError('Unidades por pacote: um número inteiro de 1 a 100.000.')
      const boxSize = input.boxSize ?? null
      if (boxSize != null && !(Number.isInteger(boxSize) && boxSize >= input.packSize && boxSize <= 1_000_000)) throw new RuleError('Unidades por caixa: um número inteiro, pelo menos o de um pacote (ou deixe vazio).')
      if (!/^[A-Z0-9]{1,10}$/.test(code)) throw new RuleError('Código: até 10 letras e números, sem espaço (ex.: TAMPA, F15).')
      if (supplies().some((x) => nameKey(x.name) === nameKey(name))) throw new RuleError(`Já existe o insumo ${name}.`)
      if (supplies().some((x) => x.code === code)) throw new RuleError(`O código I-${code} já é de outro insumo.`)
      const row: Supply = { id: id('i'), name, packSize: input.packSize, boxSize, code, active: true }
      supplies().push(row)

      return { ...row }
    },

    async removeSupply(sid) {
      need('cadastros')

      const i = supplies().findIndex((x) => x.id === sid)
      if (i < 0) throw new RuleError('Insumo não encontrado.')
      if (supplyMoves().some((m) => m.supplyId === sid)) throw new RuleError('Este insumo já teve entrada ou saída: não dá para apagar.')
      supplies().splice(i, 1)

    },

    async supplyIn(lines) {
      const s = need('guardar')

      const out = checkLines(lines).map((l) => recordSupply('entrada', l.supplyId, l.units, supplyBalance(l.supplyId) + l.units, null, s))

      return out.map(toSupplyMove)
    },

    async supplyOut(lines) {
      const s = need('retirar')

      const ok = checkLines(lines)
      for (const l of ok) {
        const have = supplyBalance(l.supplyId)
        if (l.units > have) throw new RuleError(`${findSupply(l.supplyId).name}: tem ${have.toLocaleString('pt-BR')} un no estoque, não dá para tirar ${l.units.toLocaleString('pt-BR')}.`)
      }
      const out = ok.map((l) => recordSupply('saida', l.supplyId, l.units, supplyBalance(l.supplyId) - l.units, null, s))

      return out.map(toSupplyMove)
    },

    async adjustSupply(sid, counted, note) {
      const s = need('inventario')

      findSupply(sid)
      if (!(Number.isInteger(counted) && counted >= 0)) throw new RuleError('A contagem é um número inteiro de unidades (0 ou mais).')
      if (note.trim().length < 5) throw new RuleError('Diga o motivo do ajuste.')
      const diff = counted - supplyBalance(sid)
      if (diff === 0) throw new RuleError('A contagem bate com o saldo: não há o que ajustar.')
      const m = recordSupply('ajuste', sid, diff, counted, note.trim(), s)

      return toSupplyMove(m)
    },

    async listSupplyMoves(filter = {}) {
      need('historico')

      return supplyMoves()
        .filter((m) => {
          if (filter.supplyId && m.supplyId !== filter.supplyId) return false
          if (filter.period) {
            const d = new Date(Date.parse(m.at) - 3 * 3_600_000).toISOString().slice(0, 10)
            if (d < filter.period.from || d > filter.period.to) return false
          }
          return true
        })
        .reverse()
        .map(toSupplyMove)
    },


  }
}
