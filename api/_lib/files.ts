import { AsyncLocalStorage } from 'node:async_hooks'
import { del, get } from '@vercel/blob'
import { query } from './database.js'

export interface FileStore {
  read(path: string): Promise<{ stream: ReadableStream<Uint8Array>; size: number } | null>
  remove(path: string): Promise<void>
}
const stores = new AsyncLocalStorage<FileStore>()
export const withFileStore = <T>(store: FileStore, run: () => T) => stores.run(store,run)
export function fileStore(): FileStore {
  return stores.getStore() ?? {
    async read(path) {
      const file = await get(path,{ access:'private',useCache:false })
      return file?.statusCode === 200 ? { stream:file.stream,size:file.blob.size } : null
    },
    remove: (path) => del(path),
  }
}
/** Outbox: falhas não desfazem uma compra já salva nem perdem a limpeza pendente. */
export async function cleanupFiles() {
  try { await drainFiles() }
  catch { console.warn('A limpeza de arquivos será retomada na próxima operação.') }
}
async function drainFiles() {
  await query(`insert into arquivos_a_excluir(caminho,quem)
    select caminho,quem from uploads_nota where not usado and quando < now() - interval '15 minutes'
    on conflict do nothing`)
  await query("delete from uploads_nota where not usado and quando < now() - interval '15 minutes'")
  for (const row of await query('select caminho from arquivos_a_excluir order by quando limit 20')) {
    try {
      await fileStore().remove(String(row.caminho))
      await query('delete from arquivos_a_excluir where caminho=$1',[row.caminho])
    } catch {
      // Uma próxima operação de notas/exclusão tenta novamente.
    }
  }
}
