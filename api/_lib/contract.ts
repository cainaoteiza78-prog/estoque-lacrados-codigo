// =============================================================================
// CONTRATO entre o front (Claude) e o back-end (Codex).
//
// As telas só conversam com `Repository` (src/data/server-repo.ts, Neon + API).
// demo-repo.ts permanece apenas como referência de regra para testes.
//
// Regras deste arquivo:
//   · nenhum lado muda assinatura sozinho; mudança proposta vai para docs/CONTRATO-MUDANCAS.md
//   · datas "AAAA-MM-DD" são datas de calendário em horário de Brasília
//   · instantes são ISO 8601 com fuso
//   · dinheiro em reais (number), arredondado a 2 casas
//   · CUSTO: quem não tem a permissão `ver_custo` recebe `null` em todo campo de custo.
//     Isso é garantido pelo servidor, não pela tela.
//   · erro de regra de negócio = `RuleError` com mensagem pronta para mostrar
//   · registros de movimentação são imutáveis: correção = novo registro
// =============================================================================

export type Role = 'adm' | 'gestor' | 'operador'

export type Permission =
  | 'buscar' // ver saldo e localização
  | 'guardar' // guardar frasco novo e mover entre posições
  | 'retirar'
  | 'devolver' // devolver ao estoque um frasco já retirado (motivo + observação)
  | 'compras' // lançar compra e imprimir etiquetas
  | 'inventario' // conferir posição e aprovar ajustes
  | 'cadastros' // perfumes, fornecedores e posições
  | 'historico' // ver e exportar todas as movimentações
  | 'ver_custo' // custos, valor em estoque e relatórios financeiros
  | 'gerir_usuarios' // criar pessoas, cartões e mudar permissões

export const PERMISSIONS: readonly Permission[] = [
  'buscar',
  'guardar',
  'retirar',
  'devolver',
  'compras',
  'inventario',
  'cadastros',
  'historico',
  'ver_custo',
  'gerir_usuarios',
]

/** Permissões iniciais de cada perfil. O ADM pode ajustar pessoa a pessoa. */
export const ROLE_PRESET: Record<Role, Permission[]> = {
  adm: [...PERMISSIONS],
  gestor: ['buscar', 'guardar', 'retirar', 'devolver', 'compras', 'inventario', 'cadastros', 'historico'],
  operador: ['buscar', 'guardar', 'retirar'],
}

export class RuleError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'RuleError'
  }
}

export interface Period {
  from: string
  to: string
}

// ------------------------------------------------------------------ pessoas

/**
 * UID do cartão como o sistema guarda e compara: só letras e números, maiúsculas.
 * O NFC Tools mostra "04:A1:B2:…"; o leitor USB pode mandar "04A1B2…" ou "04 a1 b2".
 */
export const normalizeCardUid = (raw: string) => raw.toUpperCase().replace(/[^0-9A-Z]/g, '')

export interface Card {
  id: string
  /** identificador lido pelo leitor NFC, já em `normalizeCardUid` */
  uid: string
  /** apelido para achar o cartão na lista, ex.: "Chaveiro azul" */
  label: string
  active: boolean
  createdAt: string
}

export interface Profile {
  id: string
  name: string
  role: Role
  permissions: Permission[]
  active: boolean
  /** login com senha (só ADM e gestor) · null = entra só com cartão */
  username: string | null
  cards: Card[]
  /** o ADM principal: não pode ser desativado nem perder permissões */
  isOwner: boolean
  createdAt: string
}

export type SignInMethod = 'cartao' | 'senha'

export interface Session {
  profile: Profile
  method: SignInMethod
  /** minutos sem uso até a sessão cair (volta para "aproxime o cartão") */
  idleMinutes: number
}

// ------------------------------------------------------------------ catálogo

/** concentração escrita no nome (só para achar o produto na loja; o perfume não tem esse campo) */
export type Concentration = 'EDP' | 'EDT' | 'Parfum' | 'Extrait' | 'EDC' | 'Elixir'

// ------------------------------------------------------------------ nomes padronizados (marca e perfume)

/** palavras de ligação que ficam minúsculas no meio do nome ("Acqua di Giò", "Born in Roma") */
const NAME_LOWER = new Set(['de', 'di', 'du', 'des', 'del', 'della', 'da', 'do', 'das', 'dos', 'in', 'e', 'et', "d'"])

/**
 * Forma padrão de um nome de marca ou perfume, aplicada pelo servidor ao salvar:
 * espaços limpos, apóstrofo reto, Primeira Letra Maiúscula, ligações minúsculas,
 * siglas (até 3 letras maiúsculas: YSL, VIP) e grafias mistas (McQueen) como foram digitadas.
 * Tudo em CAIXA ALTA (caps lock) é tratado como minúsculo antes.
 */
export function formatName(raw: string) {
  let s = raw.normalize('NFC').replace(/[‘’´`]/g, "'").replace(/\s+/g, ' ').trim()
  s = s.replace(/\s*&\s*/g, ' & ')
  if (!/\p{Ll}/u.test(s) && /\p{Lu}{4,}/u.test(s)) s = s.toLowerCase()
  const up = (w: string) => w.charAt(0).toUpperCase() + w.slice(1)
  return s
    .split(' ')
    .map((w, i) => {
      if (/\p{Lu}/u.test(w.slice(1)) && /\p{Ll}/u.test(w)) return up(w) // McQueen, L'Homme
      if (/^\p{Lu}{1,3}$/u.test(w)) return w // sigla
      const lw = w.toLowerCase()
      if (i > 0 && NAME_LOWER.has(lw)) return lw
      // L'Homme, d'Hermès: a letra depois do apóstrofo também sobe
      const ap = /^(\p{L})'(\p{L})(.*)$/u.exec(lw)
      if (ap) return `${i > 0 && ap[1] === 'd' ? 'd' : ap[1].toUpperCase()}'${ap[2].toUpperCase()}${ap[3]}`
      // palavras com hífen sobem em cada parte (Saint-Germain)
      return lw.split('-').map(up).join('-')
    })
    .join(' ')
}

/** Chave de comparação: sem acento, maiúscula, espaço, hífen, apóstrofo ou pontuação ("Jean-Paul" = "jean paul"). */
export const nameKey = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/&/g, 'e')
    .replace(/[^\p{L}\p{N}]/gu, '')

/** Nomes diferentes, mas tão parecidos que podem ser erro de digitação ("Elixer" × "Elixir"). */
export function similarName(a: string, b: string) {
  const x = nameKey(a)
  const y = nameKey(b)
  if (!x || !y || x === y) return false
  const len = Math.min(x.length, y.length)
  const max = len >= 10 ? 2 : len >= 5 ? 1 : 0
  if (!max || Math.abs(x.length - y.length) > max) return false
  // distância de edição (troca, falta ou sobra de letra), parando cedo
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j)
  for (let i = 1; i <= x.length; i++) {
    const cur = [i]
    for (let j = 1; j <= y.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1))
    if (Math.min(...cur) > max) return false
    prev = cur
  }
  return prev[y.length] <= max
}

/** Marca do perfume: cadastrada uma vez e escolhida na lista ao cadastrar o perfume. */
export interface Brand {
  id: string
  name: string
  active: boolean
}

/** Perfume = marca + nome (a concentração, se houver, vai no nome). O volume (ml) não é do cadastro: vem de cada linha da compra. */
export interface Perfume {
  id: string
  brandId: string
  /** nome da marca (preenchido pelo servidor a partir de `brandId`) */
  brand: string
  name: string
  active: boolean
  /** produto da loja (Nuvemshop) feito deste perfume, com os IDs de todas as variações · ausente = não ligado */
  store?: StoreLink | null
}

/** cadastro de perfume: a marca vem da lista de marcas */
export type PerfumeInput = Omit<Perfume, 'id' | 'brand' | 'store'> & { id?: string }

// ------------------------------------------------------------------ loja (Nuvemshop)

/** variação = um volume do decant (2 ml, 5 ml…) · `id` é o ID da variação na Nuvemshop */
export interface StoreVariant {
  id: number
  label: string
  volumeMl: number | null
  sku: string | null
}
/** produto da loja feito do frasco cheio (decant). Amostras, miniaturas e kits ficam de fora. */
export interface StoreProduct {
  id: number
  name: string
  /** subcategorias do produto na loja (a marca fica aqui; o nome quase nunca tem a marca) */
  brands: string[]
  published: boolean
  variants: StoreVariant[]
}
/** vínculo gravado no perfume: o ID do produto e uma foto das variações no dia */
export interface StoreLink {
  productId: number
  name: string
  variants: StoreVariant[]
  linkedAt: string
  linkedBy: string
}
export interface StoreMatch {
  product: StoreProduct
  /** outro perfume que já usa este produto (não pode ligar dois) */
  linkedTo: string | null
}

const CONC_WORDS = new Set(['eau', 'de', 'parfum', 'toilette', 'cologne', 'extrait', 'edp', 'edt', 'edc', 'intense'])
const storeWords = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/&/g, ' e ')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)

/** concentração escrita no nome (do produto da loja ou do perfume) · null = não diz */
export function storeConcentration(name: string): Concentration | null {
  const s = ` ${storeWords(name).join(' ')} `
  if (s.includes(' extrait ')) return 'Extrait'
  if (s.includes(' eau de parfum ') || s.includes(' edp ')) return 'EDP'
  if (s.includes(' eau de toilette ') || s.includes(' edt ')) return 'EDT'
  if (s.includes(' eau de cologne ') || s.includes(' cologne ') || s.includes(' edc ')) return 'EDC'
  if (s.includes(' parfum ')) return 'Parfum'
  if (s.includes(' elixir ')) return 'Elixir'
  return null
}

/**
 * Produtos da loja que podem ser este perfume, do mais provável ao menos.
 * Com `text`, é a busca manual: todos os que têm as palavras no nome, marca ou SKU.
 */
export function matchStoreProducts(p: Pick<Perfume, 'brand' | 'name'>, catalog: StoreProduct[], text = ''): StoreProduct[] {
  const typed = storeWords(text)
  if (typed.length) {
    return catalog
      .filter((x) => {
        const hay = storeWords(`${x.name} ${x.brands.join(' ')} ${x.variants.map((v) => v.sku ?? '').join(' ')}`).join(' ')
        return typed.every((w) => hay.includes(w))
      })
      .slice(0, 20)
  }
  const brand = storeWords(p.brand)
  // a marca sai do nome, menos quando o perfume se chama como a marca (Chloé, Gabriela Sabatini)
  const words = (s: string) => {
    const all = storeWords(s).filter((w) => !CONC_WORDS.has(w))
    const rest = all.filter((w) => !brand.includes(w))
    return rest.length ? rest : all
  }
  const want = words(p.name)
  const wantConc = storeConcentration(p.name)
  if (!want.length) return []
  const scored = catalog.flatMap((x) => {
    const got = words(x.name)
    const hit = want.filter((w) => got.includes(w)).length / want.length
    if (hit < 0.5) return []
    const sameBrand = x.brands.some((b) => nameKey(b) === nameKey(p.brand)) || nameKey(x.name).startsWith(nameKey(p.brand))
    const conc = storeConcentration(x.name)
    const score = hit * 60 + (sameBrand ? 25 : 0) + (!wantConc ? 0 : conc === wantConc ? 15 : conc ? -20 : 0) - got.filter((w) => !want.includes(w)).length * 4
    return score >= 40 ? [{ x, score }] : []
  })
  return scored.sort((a, b) => b.score - a.score || a.x.name.localeCompare(b.x.name)).slice(0, 8).map((s) => s.x)
}

/** maior volume (ml) aceito numa linha da compra */
export const MAX_VOLUME_ML = 999

export interface Supplier {
  id: string
  name: string
  active: boolean
}

/** nicho = célula da prateleira (1A…4D) · secao = posição de uma seção (em cima da prateleira, caixas…) */
export type PositionKind = 'nicho' | 'secao'

/**
 * Seção do estoque fora da grade da prateleira ("Em cima da prateleira", "Caixas"…), cadastrada pelo gestor.
 * `order` diz onde ela fica no desenho, de cima para baixo: negativo = acima da prateleira, positivo = abaixo.
 */
export interface Section {
  id: string
  name: string
  order: number
}

export interface Position {
  id: string
  /** nome curto e único, impresso grande na etiqueta: "1A", "T1", "CX-01" */
  code: string
  kind: PositionKind
  /** seção da posição · null = nicho da prateleira */
  sectionId: string | null
  /** só para nicho: linha 1..n (de cima para baixo) e coluna 1..n (A = 1) */
  row: number | null
  col: number | null
  /** descrição livre, ex.: "Caixa branca embaixo da mesa" */
  note: string | null
  /** quantos frascos cabem aqui. O servidor recusa guardar acima disso. */
  capacity: number
  active: boolean
}

/** Texto do código de barras de uma posição (distingue de frasco na leitura). */
export const positionBarcode = (code: string) => `P-${code}`

/** Colunas da prateleira (A = 1) e limites do desenho */
export const SHELF_COLS = 'ABCDEFGH'
export const SHELF_MAX_ROWS = 20

/**
 * Mudar uma posição de lugar. Nicho: nova linha/coluna (o nome passa a ser a coordenada nova).
 * Topo/caixa: nome curto e descrição de onde fica. Nome novo = código de barras novo.
 */
export interface MovePositionInput {
  code: string
  row: number | null
  col: number | null
  note: string | null
}

// ------------------------------------------------------------------ frascos

export type BottleStatus = 'aguardando_guarda' | 'em_estoque' | 'retirado' | 'extraviado'

/** perfume de um frasco ou de uma linha da compra, com o volume do frasco */
export interface PerfumeRef {
  id: string
  brand: string
  name: string
  /** volume do frasco (ml), informado na linha da compra */
  volumeMl: number
  /** frasco tester (informado na linha da compra) · aparece como "(tester)" depois do nome */
  tester: boolean
}

/**
 * O mesmo perfume em volumes diferentes é item diferente no estoque ("Sauvage EDT 100 ml" ≠ "60 ml").
 * Tester também separa: "Sauvage EDP (tester) 100 ml" ≠ "Sauvage EDP 100 ml".
 */
export const variantKey = (p: { id: string; volumeMl: number; tester?: boolean }) => `${p.id}@${p.volumeMl}${p.tester ? '@tester' : ''}`

export interface Bottle {
  /** lote + sequência: "0142-07" (Code 128 na etiqueta) */
  code: string
  lotId: string
  lotCode: string
  perfume: PerfumeRef
  status: BottleStatus
  positionCode: string | null
  /** já foi aberto alguma vez (marcado na devolução ou porque chegou aberto na compra) */
  opened: boolean
  /** ml que veio no frasco quando chegou com menos que o volume do perfume · null = cheio */
  contentMl: number | null
  /** custo do frasco = unitário da nota + frete do lote ÷ frascos do lote · null sem `ver_custo` ou pendente */
  cost: number | null
  costEstimated: boolean
  enteredAt: string
  /** última movimentação */
  updatedAt: string
}

export type MovementKind = 'entrada' | 'guarda' | 'movimentacao' | 'retirada' | 'devolucao' | 'ajuste'

export interface Movement {
  id: string
  at: string
  kind: MovementKind
  bottleCode: string
  perfume: PerfumeRef
  from: string | null
  to: string | null
  userId: string
  userName: string
  via: SignInMethod
  /** devolução e ajuste: motivo obrigatório */
  reason: string | null
  /** devolução: observação obrigatória (mini-relatório) */
  note: string | null
}

export interface BottleDetail {
  bottle: Bottle
  /** rascunho = etiquetas do lote ainda não impressas (o frasco não pode ser guardado nem retirado) */
  lotStatus: LotStatus
  supplierName: string
  invoice: string | null
  history: Movement[]
}

// ------------------------------------------------------------------ consulta

/** uma linha por perfume + volume */
export interface StockRow {
  perfume: PerfumeRef
  /** em estoque + aguardando guarda */
  total: number
  waiting: number
  byPosition: { code: string; count: number }[]
  /** custo médio dos frascos presentes · null sem `ver_custo` */
  avgCost: number | null
  value: number | null
  lastMoveAt: string | null
}

export interface StockFilter {
  q?: string
  brand?: string
  positionCode?: string
  /** incluir perfume + volume que já teve frasco e hoje está com saldo zero */
  includeEmpty?: boolean
}

export interface PositionContent {
  position: Position
  bottles: Bottle[]
}

// ------------------------------------------------------------------ compras

export interface LotItemInput {
  perfumeId: string
  quantity: number
  /** volume de cada frasco desta linha (ml), de 1 a `MAX_VOLUME_ML` */
  volumeMl: number
  /**
   * ml que veio em cada frasco desta linha, quando chegou aberto com menos que `volumeMl`.
   * null (ou igual ao volume) = cheio. Os frascos da linha ficam marcados como abertos.
   */
  contentMl?: number | null
  /** os frascos desta linha são tester (ausente = não) */
  tester?: boolean
  /** com imposto · null = custo pendente (gestor lança sem ver custo) */
  unitCost: number | null
}

export interface LotInput {
  supplierId: string
  date: string
  invoice: string | null
  /** frete da nota, se não estiver embutido · rateado igualmente entre os frascos */
  freight: number | null
  items: LotItemInput[]
  /** carga inicial: custo informado é estimado */
  costEstimated: boolean
}

/** PDF da nota fiscal anexado ao lote */
export interface InvoiceFile {
  name: string
  /** bytes */
  size: number
  uploadedAt: string
  uploadedByName: string
}
/** limite do PDF da nota */
export const INVOICE_MAX_BYTES = 10 * 1024 * 1024

export interface LotItem {
  /** `perfume.volumeMl` = volume dos frascos desta linha */
  perfume: PerfumeRef
  quantity: number
  /** ver `LotItemInput.contentMl` */
  contentMl: number | null
  unitCost: number | null
  /** unitário + frete rateado */
  bottleCost: number | null
  firstCode: string
  lastCode: string
}

/**
 * rascunho   = lançada, etiquetas ainda não impressas: dá para editar tudo
 * pendente   = etiquetas impressas, frascos sendo guardados
 * finalizada = todos os frascos guardados e alguém finalizou a compra
 */
export type LotStatus = 'rascunho' | 'pendente' | 'finalizada'

export interface Lot {
  id: string
  /** "0142" */
  code: string
  supplierId: string
  supplierName: string
  date: string
  /** número da NF (lotes antigos; o lançamento não pede mais) */
  invoice: string | null
  /** PDF da nota anexado · null = sem anexo */
  invoiceFile: InvoiceFile | null
  freight: number | null
  costPending: boolean
  costEstimated: boolean
  bottleCount: number
  /** quantos ainda aguardam guarda */
  waitingCount: number
  totalCost: number | null
  items: LotItem[]
  createdByName: string
  createdAt: string
  status: LotStatus
  /** primeira impressão das etiquetas · null = rascunho */
  labelsPrintedAt: string | null
  closedAt: string | null
  closedByName: string | null
  /** compra finalizada guardada fora da lista principal · null = na lista */
  archivedAt: string | null
}

/**
 * Compra apagada (rascunho ou pendente lançada errado). Some das listas, dos frascos,
 * do estoque e do histórico; fica só este registro, com o porquê.
 */
export interface DeletedLot {
  code: string
  supplierName: string
  date: string
  bottleCount: number
  createdByName: string
  deletedAt: string
  deletedByName: string
  reason: string
}
/** mínimo de letras do porquê ao apagar uma compra (regra do servidor; a tela não mostra o número) */
export const DELETE_REASON_MIN = 5

export interface LotCostsInput {
  freight: number | null
  /** na mesma ordem de `Lot.items` */
  unitCosts: number[]
  costEstimated: boolean
}

// ------------------------------------------------------------------ operações

export interface ReturnInput {
  code: string
  reason: 'retirado por engano' | 'frasco aberto que volta' | 'outro'
  /** obrigatória: o porquê do retorno */
  note: string
  opened: boolean
  /** para onde o frasco volta: a posição de onde saiu, se ainda couber (a tela sugere) · respeita a lotação */
  positionCode: string
}
export const RETURN_REASONS: readonly ReturnInput['reason'][] = ['retirado por engano', 'frasco aberto que volta', 'outro']

export interface InventoryCheck {
  positionCode: string
  /** esperados e lidos */
  ok: Bottle[]
  /** esperados aqui e não lidos */
  missing: Bottle[]
  /** lidos aqui, mas o sistema diz que estão em outro lugar (ou retirados) */
  extra: Bottle[]
  /** códigos lidos que não existem */
  unknown: string[]
}

export type AdjustmentAction =
  | 'extraviado' // faltou: marca como extraviado
  | 'trazer_para_ca' // sobrou: registra que o frasco está nesta posição

export interface AdjustmentInput {
  code: string
  action: AdjustmentAction
}

// ------------------------------------------------------------------ histórico e relatórios

export interface MovementFilter {
  period?: Period
  userId?: string
  perfumeId?: string
  kind?: MovementKind
  q?: string
}

export interface Report {
  period: Period
  bottlesInStock: number
  perfumesInStock: number
  waiting: number
  /** null sem `ver_custo` */
  stockValue: number | null
  withdrawals: number
  entries: number
  byUser: { userId: string; name: string; withdrawals: number; moves: number }[]
  /** giro: saídas do período por perfume */
  byPerfume: { perfume: PerfumeRef; withdrawals: number; inStock: number }[]
  /** frascos sem movimentação há mais de `idleDays` */
  idle: Bottle[]
  idleDays: number
  byLot: { lotCode: string; supplierName: string; date: string; bottles: number; left: number; totalCost: number | null }[]
}

// ------------------------------------------------------------------ insumos (tampas, frascos vazios, válvulas)

/**
 * Insumo comprado em pacote fechado (mesmos pacotes da MFM Shop). Não tem posição na prateleira:
 * o saldo é um número de unidades. O código de barras é o mesmo para todo pacote do mesmo insumo.
 */
export interface Supply {
  id: string
  name: string
  /** unidades num pacote fechado (tampa preta = 400) */
  packSize: number
  /** unidades numa caixa fechada (tampa preta = 6000, 15 pacotes) · null = insumo sem etiqueta de caixa */
  boxSize: number | null
  /** parte curta do código de barras: "TAMPA" → etiqueta "I-TAMPA" */
  code: string
  active: boolean
}

/** Texto do código de barras de um insumo (distingue de frasco e de posição na leitura). */
export const supplyBarcode = (code: string) => `I-${code}`
/** Código de barras da caixa do insumo: "I-TAMPA-CX" (bipar soma `boxSize` unidades). */
export const supplyBoxBarcode = (code: string) => `I-${code}-CX`

export interface SupplyRow {
  supply: Supply
  /** saldo em unidades */
  units: number
  lastMoveAt: string | null
}

export type SupplyMoveKind = 'entrada' | 'saida' | 'ajuste'

export interface SupplyMove {
  id: string
  at: string
  kind: SupplyMoveKind
  supplyId: string
  supplyName: string
  /** entrada/saída: unidades que entraram ou saíram · ajuste: diferença (pode ser negativa) */
  units: number
  /** saldo do insumo depois deste registro */
  balanceAfter: number
  userId: string
  userName: string
  via: SignInMethod
  /** ajuste: motivo obrigatório */
  note: string | null
}

export interface SupplyLine {
  supplyId: string
  /** unidades (inteiro ≥ 1) */
  units: number
}

// ------------------------------------------------------------------ repositório

export interface Repository {
  readonly mode: 'demo' | 'servidor'

  // sessão
  getSession(): Promise<Session | null>
  onSessionChange(cb: (s: Session | null) => void): () => void
  signInWithCard(uid: string): Promise<Session>
  signInWithPassword(username: string, password: string): Promise<Session>
  signOut(): Promise<void>
  /**
   * Com alguém dentro: a leitura é um cartão cadastrado? 'proprio' = da pessoa da sessão,
   * 'outro' = de outra pessoa (não diz de quem), null = não é cartão. Não troca a sessão.
   */
  identifyCard(uid: string): Promise<'proprio' | 'outro' | null>

  // consulta
  listStock(filter?: StockFilter): Promise<StockRow[]>
  getBottle(code: string): Promise<BottleDetail | null>
  listPositions(): Promise<Position[]>
  /** todas as posições ativas com os frascos presentes (mapa) */
  getMap(): Promise<PositionContent[]>
  listWaiting(): Promise<Bottle[]>

  // operações (valida permissão e status no servidor)
  storeBottles(codes: string[], positionCode: string): Promise<Movement[]>
  withdrawBottles(codes: string[]): Promise<Movement[]>
  /** devolve e já guarda na posição informada (um só registro: devolução com `to`) */
  returnBottle(input: ReturnInput): Promise<Movement>

  // compras
  listLots(): Promise<Lot[]>
  getLot(id: string): Promise<Lot | null>
  createLot(input: LotInput): Promise<Lot>
  /** só em rascunho (etiquetas não impressas): troca os dados e refaz os códigos do lote */
  updateLot(lotId: string, input: LotInput): Promise<Lot>
  /** registra a primeira impressão das etiquetas: o lote sai do rascunho e não pode mais ser editado */
  markLabelsPrinted(lotId: string): Promise<Lot>
  /** finaliza a compra · recusa se algum frasco ainda aguarda guarda */
  finishLot(lotId: string): Promise<Lot>
  /**
   * Apaga a compra (`compras`). Recusa compra finalizada (só arquivar).
   * Os frascos e as movimentações dela somem; o número do lote nunca é reaproveitado.
   */
  deleteLot(lotId: string, reason: string): Promise<void>
  /** compras apagadas, da mais recente para a mais antiga */
  listDeletedLots(): Promise<DeletedLot[]>
  /** arquiva (ou volta para a lista) uma compra finalizada (`compras`) */
  setLotArchived(lotId: string, archived: boolean): Promise<Lot>
  /** só `ver_custo`: completa ou corrige custos (registra na auditoria). Compra finalizada: só completar o que está pendente. */
  setLotCosts(lotId: string, input: LotCostsInput): Promise<Lot>
  /** códigos dos frascos de um lote, na ordem (para imprimir) */
  listLotBottles(lotId: string): Promise<Bottle[]>
  /** anexa ou troca o PDF da nota (`compras`; recusa compra finalizada; só PDF, até `INVOICE_MAX_BYTES`) */
  attachInvoice(lotId: string, file: File): Promise<Lot>
  /** o PDF anexado, para abrir ou baixar · null se não houver */
  getInvoiceFile(lotId: string): Promise<Blob | null>
  /** tira o PDF anexado (`compras`; recusa compra finalizada) */
  removeInvoice(lotId: string): Promise<Lot>

  // inventário
  checkPosition(positionCode: string, scanned: string[]): Promise<InventoryCheck>
  applyAdjustments(positionCode: string, adjustments: AdjustmentInput[], reason: string): Promise<Movement[]>

  // histórico e relatórios
  listMovements(filter?: MovementFilter): Promise<Movement[]>
  getReport(period: Period, idleDays: number): Promise<Report>

  // cadastros
  listBrands(): Promise<Brand[]>
  /** renomear a marca muda o nome em todos os perfumes dela */
  saveBrand(b: Omit<Brand, 'id'> & { id?: string }): Promise<Brand>
  /** apaga a marca · recusa se ela ainda tiver perfumes */
  removeBrand(id: string): Promise<void>
  listPerfumes(): Promise<Perfume[]>
  savePerfume(p: PerfumeInput): Promise<Perfume>
  /** apaga o perfume · recusa se ele estiver em alguma compra */
  removePerfume(id: string): Promise<void>
  /** produtos da loja que podem ser este perfume (`cadastros`) · `text` = busca manual */
  listStoreMatches(perfumeId: string, text?: string): Promise<StoreMatch[]>
  /** liga o perfume ao produto da loja e grava os IDs de todas as variações (`cadastros`) · null = desliga */
  linkStore(perfumeId: string, productId: number | null): Promise<Perfume>
  listSuppliers(): Promise<Supplier[]>
  saveSupplier(s: Omit<Supplier, 'id'> & { id?: string }): Promise<Supplier>
  /** apaga o fornecedor · recusa se ele estiver em alguma compra */
  removeSupplier(id: string): Promise<void>
  savePosition(p: Omit<Position, 'id'> & { id?: string }): Promise<Position>
  /**
   * Muda a posição de lugar (e de nome, se for o caso). Os frascos guardados nela vão junto:
   * cada um ganha um registro `movimentacao` do nome antigo para o novo. A etiqueta antiga deixa de valer.
   */
  movePosition(id: string, input: MovePositionInput): Promise<Position>
  /** seções, de cima para baixo (`order`) */
  listSections(): Promise<Section[]>
  /** cria (no topo de tudo ou embaixo de tudo) ou renomeia uma seção (`cadastros`) */
  saveSection(input: { id?: string; name: string; place?: 'acima' | 'abaixo' }): Promise<Section>
  /** sobe (-1) ou desce (+1) a seção um lugar no desenho; pode passar para o outro lado da prateleira */
  moveSection(id: string, dir: -1 | 1): Promise<Section[]>
  /** apaga a seção · só sem posições */
  removeSection(id: string): Promise<void>
  /**
   * Tira a posição do cadastro (a casa da prateleira fica livre e o nome pode ser usado de novo).
   * Só posição vazia. O histórico dos frascos que passaram por ela continua com o nome.
   */
  removePosition(id: string): Promise<void>

  // insumos
  /** todos os insumos (ativos) com o saldo em unidades */
  listSupplies(): Promise<SupplyRow[]>
  /** cadastra um insumo (`cadastros`) · código único, só letras e números */
  saveSupply(input: { name: string; packSize: number; boxSize: number | null; code: string }): Promise<Supply>
  /** apaga o insumo (`cadastros`) · só se nunca teve entrada nem saída */
  removeSupply(id: string): Promise<void>
  /** entrada de insumos (`guardar`) */
  supplyIn(lines: SupplyLine[]): Promise<SupplyMove[]>
  /** saída de insumos (`retirar`) · recusa tirar mais do que o saldo */
  supplyOut(lines: SupplyLine[]): Promise<SupplyMove[]>
  /** contagem (`inventario`): o saldo passa a ser `countedUnits`; registra a diferença com o motivo */
  adjustSupply(supplyId: string, countedUnits: number, note: string): Promise<SupplyMove>
  /** registros dos insumos, do mais recente para o mais antigo (`historico`) */
  listSupplyMoves(filter?: { supplyId?: string; period?: Period }): Promise<SupplyMove[]>

  // pessoas (só `gerir_usuarios`)
  listUsers(): Promise<Profile[]>
  saveUser(input: { id?: string; name: string; role: Role; permissions: Permission[]; username: string | null; password?: string }): Promise<Profile>
  setUserActive(id: string, active: boolean): Promise<void>
  addCard(userId: string, uid: string, label: string): Promise<Card>
  setCardActive(userId: string, cardId: string, active: boolean): Promise<void>

}
