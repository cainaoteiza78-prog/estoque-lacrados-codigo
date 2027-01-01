import { AsyncLocalStorage } from 'node:async_hooks'
import { neon, neonConfig, Pool } from '@neondatabase/serverless'
import WebSocket from 'ws'

export interface Connection {
  query<T extends Record<string, unknown> = Record<string, unknown>>(text: string, values?: unknown[]): Promise<T[]>
}
export interface Database extends Connection {
  transaction<T>(run: (connection: Connection) => Promise<T>): Promise<T>
}
const databases = new AsyncLocalStorage<Database>()
const connections = new AsyncLocalStorage<Connection>()
let production: Database | undefined

/** Único ponto de acesso. Testes injetam PGlite, sem carregar .env ou abrir rede. */
export function withDatabase<T>(database: Database, run: () => T): T {
  return databases.run(database, run)
}
function database(): Database {
  const injected = databases.getStore()
  if (injected) return injected
  if (!production) {
    const url = process.env.DATABASE_URL
    if (!url) throw new Error('Variável DATABASE_URL não configurada no servidor.')
    const http = neon(url)
    neonConfig.webSocketConstructor = WebSocket
    const pool = new Pool({ connectionString: url, max: 3, connectionTimeoutMillis:10_000, idleTimeoutMillis:5_000 })
    pool.on('error',() => console.error('A conexão ociosa com o banco foi encerrada.'))
    production = {
      query: async <T extends Record<string, unknown>>(text: string, values?: unknown[]) => await http.query(text, values ?? []) as T[],
      async transaction(run) {
        const client = await pool.connect()
        try {
          await client.query('BEGIN')
          const result = await run({ query: async (text, values) => (await client.query(text, values)).rows })
          await client.query('COMMIT')
          return result
        } catch (error) {
          await client.query('ROLLBACK')
          throw error
        } finally {
          client.release()
        }
      },
    }
  }
  return production
}
export const query: Connection['query'] = (text, values) => (connections.getStore() ?? database()).query(text, values)
export function transaction<T>(run: () => Promise<T>): Promise<T> {
  if (connections.getStore()) return run()
  return database().transaction((connection) => connections.run(connection, run))
}

/** Mantém as tagged templates das rotas de autenticação já publicadas. */
export function sql() {
  return (parts: TemplateStringsArray, ...values: unknown[]) =>
    query(parts.reduce((text, part, i) => text + (i ? `$${i}` : '') + part, ''), values)
}
