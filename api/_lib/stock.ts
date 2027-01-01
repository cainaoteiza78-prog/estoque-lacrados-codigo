import { audit, currentSession, expired, handle, hashToken, json, loadProfiles, RuleError, SessionExpired, sessionDto, type Ctx } from './core.js'
import { query, transaction } from './database.js'
import { nameKey } from './contract.js'
import { cleanupFiles } from './files.js'
import { storeCatalog } from './nuvemshop.js'
import { createRules, type StockRepository } from './rules.js'
import type { DB, LotRow } from './rows.js'

export const operations = {
  estoque: ['listStock','getBottle','listPositions','getMap','listWaiting','storeBottles','withdrawBottles','returnBottle','checkPosition','applyAdjustments','listMovements','getReport'],
  compras: ['listLots','getLot','createLot','updateLot','markLabelsPrinted','finishLot','deleteLot','listDeletedLots','setLotArchived','setLotCosts','listLotBottles'],
  cadastros: ['listBrands','saveBrand','removeBrand','listPerfumes','savePerfume','removePerfume','listStoreMatches','linkStore','listSuppliers','saveSupplier','removeSupplier','savePosition','movePosition','listSections','saveSection','moveSection','removeSection','removePosition'],
  insumos: ['listSupplies','saveSupply','removeSupply','supplyIn','supplyOut','adjustSupply','listSupplyMoves'],
} as const
export type Route = keyof typeof operations
export type Operation = (typeof operations)[Route][number]
export const isWrite = (op: string) => !/^(list|get|check)/.test(op)
type Collection = 'brands' | 'perfumes' | 'suppliers' | 'sections' | 'positions' | 'lots' | 'bottles' | 'movements' | 'deletedLots' | 'supplies' | 'supplyMoves'
const tables: { key: Collection; table: string; pk: string; order: string }[] = [
  { key:'brands',table:'marcas',pk:'id',order:'ordem' },
  { key:'perfumes',table:'perfumes',pk:'id',order:'ordem' },
  { key:'suppliers',table:'fornecedores',pk:'id',order:'ordem' },
  { key:'sections',table:'secoes',pk:'id',order:'ordem' },
  { key:'positions',table:'posicoes',pk:'id',order:'ordem' },
  { key:'lots',table:'lotes',pk:'id',order:'numero' },
  { key:'bottles',table:'frascos',pk:'codigo',order:'ordem' },
  { key:'movements',table:'movimentacoes',pk:'id',order:'ordem' },
  { key:'deletedLots',table:'compras_apagadas',pk:'numero',order:'numero' },
  { key:'supplies',table:'insumos',pk:'id',order:'ordem' },
  { key:'supplyMoves',table:'movimentos_insumo',pk:'id',order:'ordem' },
]

/** Frasco bipado: lê seu lote, os itens/perfumes dele e o histórico do código, sem varrer o estoque. */
export async function loadState(bottleCode?: string): Promise<DB> {
  const state: DB = { version:8,seq:0,session:null,users:[],brands:[],perfumes:[],suppliers:[],sections:[],positions:[],lots:[],bottles:[],movements:[],deletedLots:[],supplies:[],supplyMoves:[] }
  const scoped = bottleCode !== undefined
  const selects: string[] = []
  for (const { key,table,order } of tables) {
    let where = ''
    if (scoped) {
      if (key === 'bottles') where = 'where codigo=$1'
      else if (key === 'lots') where = 'where id in (select lote_id from frascos where codigo=$1)'
      else if (key === 'movements') where = 'where frasco_codigo=$1'
      else if (key === 'perfumes') where = 'where id in (select perfume_id from itens_lote where lote_id in (select lote_id from frascos where codigo=$1))'
      else if (key === 'suppliers') where = 'where id in (select fornecedor_id from lotes where id in (select lote_id from frascos where codigo=$1))'
      else continue
    }
    selects.push(`(select coalesce(jsonb_agg(data order by ${order}),'[]'::jsonb) from ${table} ${where}) as "${key}"`)
  }
  const lotFilter = scoped ? 'where lote_id in (select lote_id from frascos where codigo=$1)' : ''
  selects.push(`(select coalesce(jsonb_agg(jsonb_build_object('lote_id',lote_id,'data',data) order by lote_id,indice),'[]'::jsonb) from itens_lote ${lotFilter}) as items`)
  selects.push(`(select coalesce(jsonb_agg(jsonb_build_object('lote_id',lote_id,'nome',nome,'tamanho',tamanho,'quem',quem,'quando',quando)),'[]'::jsonb) from notas ${lotFilter}) as notes`)
  const [{ items,notes,...collections }] = await query<Record<string,Record<string,unknown>[]>>(`select ${selects.join(',')}`,scoped ? [bottleCode.trim()] : [])
  Object.assign(state,collections)
  if (state.lots.length) {
    const byLot = new Map<string,LotRow['items']>()
    for (const item of items) {
      const id = String(item.lote_id)
      const list = byLot.get(id) ?? []
      list.push(item.data as LotRow['items'][number])
      byLot.set(id,list)
    }
    const noteByLot = new Map(notes.map((note) => [String(note.lote_id),note]))
    for (const lot of state.lots) {
      lot.items = byLot.get(lot.id) ?? []
      const note = noteByLot.get(lot.id)
      lot.invoiceFile = note ? { name:String(note.nome),size:Number(note.tamanho),uploadedBy:String(note.quem),uploadedAt:new Date(note.quando as string).toISOString() } : null
    }
  }
  state.users = (await loadProfiles()).map((p) => ({ ...p, password:null }))
  return state
}

const rowKey = (key: Collection, row: Record<string, unknown>) => String(key === 'bottles' ? row.code : key === 'deletedLots' ? row.number : row.id)
const dataOnly = (key: Collection, row: Record<string, unknown>) => {
  if (key !== 'lots') return row
  const { items:_items, invoiceFile:_file, ...data } = row
  return data
}

type AuditRow = Record<string,unknown>
type FieldChange = { field:string; before:unknown; after:unknown }
type TableChanges = { inserted:string[]; deleted:{ id:string; before:AuditRow }[]; updated:{ id:string; fields:FieldChange[] }[] }
function changedFields(before: AuditRow, after: AuditRow, prefix = ''): FieldChange[] {
  return [...new Set([...Object.keys(before),...Object.keys(after)])].flatMap((key) => {
    const a = before[key],b = after[key],field = prefix + key
    if (JSON.stringify(a) === JSON.stringify(b)) return []
    if (a && b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b)) {
      return changedFields(a as AuditRow,b as AuditRow,field+'.')
    }
    return [{ field,before:a ?? null,after:b ?? null }]
  })
}

/** Só diferenças são gravadas. Movimentos novos são INSERT; nunca há UPDATE em histórico. */
export async function persistState(before: DB, after: DB, ctx: Ctx, op: string, args: unknown[]) {
  if (op === 'deleteLot') {
    await query('select apagar_compra($1,$2,$3)', [args[0],args[1],hashToken(ctx.token)])
    return
  }
  const compact = ['storeBottles','withdrawBottles','returnBottle','supplyIn','supplyOut'].includes(op)
  const changes: Record<string,TableChanges> = {}
  const movementIds: string[] = [],supplyMovementIds: string[] = [],codes = new Set<string>()
  const recordChange = (table: string,id: string,old?: AuditRow,row?: AuditRow) => {
    if (compact) return
    const fields = old && row ? changedFields(old,row) : []
    if (old && row && !fields.length) return
    const diff = changes[table] ??= { inserted:[],deleted:[],updated:[] }
    if (!row) diff.deleted.push({ id,before:old! })
    else if (!old) diff.inserted.push(id)
    else diff.updated.push({ id,fields })
  }
  // Remove filhos antes de seus pais. Histórico continua protegido por triggers.
  for (const { key,table,pk } of [...tables].reverse()) {
    const next = new Set((after[key] ?? []).map((r) => rowKey(key, r as unknown as Record<string, unknown>)))
    for (const row of before[key] ?? []) {
      const id = rowKey(key,row as unknown as Record<string, unknown>)
      if (!next.has(id)) {
        await query(`delete from ${table} where ${pk}=$1`, [id])
        recordChange(table,id,dataOnly(key,row as unknown as AuditRow))
      }
    }
  }
  for (const { key,table,pk } of tables) {
    const oldRows = new Map((before[key] ?? []).map((r) => [rowKey(key,r as unknown as Record<string, unknown>),r]))
    for (const row of after[key] ?? []) {
      const record = row as unknown as Record<string, unknown>
      const old = oldRows.get(rowKey(key,record))
      if (JSON.stringify(old) === JSON.stringify(row)) continue
      if (key === 'movements') {
        movementIds.push(String(record.id)); codes.add(String(record.bottleCode))
      } else if (key === 'supplyMoves') {
        supplyMovementIds.push(String(record.id))
        codes.add(`I-${after.supplies!.find((s) => s.id === record.supplyId)!.code}`)
      } else recordChange(table,rowKey(key,record),old ? dataOnly(key,old as unknown as AuditRow) : undefined,dataOnly(key,record))
      const fields = ['data','quem']
      const values: unknown[] = [JSON.stringify(dataOnly(key,record)),ctx.profile.id]
      if (['brands','perfumes','supplies'].includes(key)) { fields.push('nome_chave'); values.push(nameKey(String(record.name))) }
      if (key === 'movements') { fields.push('lote_id'); values.push(after.bottles.find((b) => b.code === record.bottleCode)!.lotId) }
      if (key === 'bottles') { fields.push('posicao_id'); values.push(record.status === 'em_estoque' ? after.positions.find((p) => p.code === record.positionCode)?.id ?? null : null) }
      if (old) {
        await query(`update ${table} set ${fields.map((f,i) => `${f}=$${i+1}`).join(',')}, quando=clock_timestamp() where ${pk}=$${values.length+1}`, [...values,rowKey(key,record)])
      } else {
        await query(`insert into ${table} (${fields.join(',')}) values (${fields.map((_,i) => `$${i+1}`).join(',')})`, values)
      }
      if (key === 'lots') {
        const lot = row as LotRow
        const oldItems = (old as LotRow | undefined)?.items ?? []
        for (let i=0;i<Math.max(oldItems.length,lot.items.length);i++) {
          recordChange('itens_lote',`${lot.id}:${i}`,oldItems[i],lot.items[i])
        }
        for (let i=0;i<lot.items.length;i++) await query(`insert into itens_lote(lote_id,indice,data,quem) values($1,$2,$3,$4)
          on conflict(lote_id,indice) do update set data=excluded.data,quem=excluded.quem,quando=clock_timestamp()`, [lot.id,i,JSON.stringify(lot.items[i]),ctx.profile.id])
        await query('delete from itens_lote where lote_id=$1 and indice >= $2', [lot.id,lot.items.length])
      }
    }
  }
  // A auditoria participa da mesma transação da operação que descreve.
  await audit(ctx.profile.id, op, typeof args[0] === 'string' ? args[0] : null,
    null,{ args,...(compact ? {} : { changes }),codes:[...codes],movementIds,supplyMovementIds,
      ...(op === 'adjustSupply' ? { balances:(after.supplyMoves ?? []).filter((m) => supplyMovementIds.includes(m.id))
        .map((m) => ({ id:m.supplyId,before:m.balanceAfter-m.units,after:m.balanceAfter })) } : {}) })
}

/** Campos de custo são ocultados novamente na borda da API (inclusive respostas futuras). */
export function redactCosts(value: unknown, allowed: boolean): unknown {
  if (allowed || value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) return value.map((v) => redactCosts(v,false))
  const costs = new Set(['cost','freight','totalCost','unitCost','bottleCost','avgCost','value','stockValue'])
  return Object.fromEntries(Object.entries(value).map(([k,v]) => [k,costs.has(k) ? null : redactCosts(v,false)]))
}

export async function lockedSession<T>(req: Request, run: (ctx: Ctx) => Promise<T>): Promise<T | Response> {
  return transaction(async () => {
    await query('select id from estoque_controle where id=1 for update')
    const ctx = await currentSession(req)
    if (!ctx) return expired()
    const result = await run(ctx)
    if (!(await currentSession(req,false))) throw new SessionExpired()
    return result
  })
}

export async function stockRoute(req: Request, route: Route) {
  return handle(req, async (body) => {
    const op = body.op as Operation
    if (!(operations[route] as readonly unknown[]).includes(op)) throw new RuleError('Operação desconhecida.')
    const args = Array.isArray(body.args) ? body.args : []
    const result = await lockedSession(req, async (ctx) => {
      validateArgs(op,args)
      const state = await loadState(op === 'getBottle' ? args[0] as string : undefined)
      const before = structuredClone(state)
      let number: number | undefined
      if (op === 'createLot') {
        if (!ctx.profile.permissions.includes('compras')) throw new RuleError('Você não tem permissão para isso.')
        // Validação recusada não consome número. A sequence SQL nunca retrocede.
        await createRules(structuredClone(state),sessionDto(ctx),1).createLot(args[0] as Parameters<StockRepository['createLot']>[0])
        number = Number((await query("select nextval('lotes_numero_seq') as n"))[0].n)
      }
      const rules = createRules(state,sessionDto(ctx),number,storeCatalog)
      const fn = rules[op] as (...args: unknown[]) => Promise<unknown>
      const out = await fn(...args)
      if (isWrite(op)) await persistState(before,state,ctx,op,args)
      return redactCosts(out,ctx.profile.permissions.includes('ver_custo')) ?? null
    })
    if (op === 'deleteLot' && !(result instanceof Response)) await cleanupFiles()
    return result instanceof Response ? result : json({ result })
  })
}

// O contrato é tipado no navegador; a fronteira HTTP também recusa formatos arbitrários.
export function validateArgs(op: keyof StockRepository, args: unknown[]) {
  const stringFirst = /^(getBottle|getLot|listLotBottles|updateLot|markLabelsPrinted|finishLot|deleteLot|setLot|checkPosition|applyAdjustments|movePosition|moveSection|remove|adjustSupply|listStoreMatches|linkStore)/.test(op)
  if (stringFirst && typeof args[0] !== 'string') throw new RuleError('Operação inválida.')
  if (/^(save|createLot|returnBottle)/.test(op) && (!args[0] || typeof args[0] !== 'object' || Array.isArray(args[0]))) throw new RuleError('Operação inválida.')
  if (op === 'storeBottles' || op === 'withdrawBottles') {
    if (!Array.isArray(args[0]) || args[0].some((c) => typeof c !== 'string') || (op === 'storeBottles' && typeof args[1] !== 'string')) throw new RuleError('Operação inválida.')
  }
  if ((op === 'supplyIn' || op === 'supplyOut') && (!Array.isArray(args[0]) || args[0].some((l) => !l || typeof l.supplyId !== 'string'))) throw new RuleError('Operação inválida.')
  if (op === 'moveSection' && args[1] !== -1 && args[1] !== 1) throw new RuleError('Operação inválida.')
  if (op === 'listStoreMatches' && args[1] !== undefined && typeof args[1] !== 'string') throw new RuleError('Operação inválida.')
  if (op === 'linkStore' && args[1] !== null && !Number.isSafeInteger(args[1])) throw new RuleError('Operação inválida.')
  if (op === 'applyAdjustments' && (!Array.isArray(args[1]) || args[1].some((a) => !a || typeof a.code !== 'string' || !['extraviado','trazer_para_ca'].includes(a.action)) || typeof args[2] !== 'string')) throw new RuleError('Operação inválida.')
}
