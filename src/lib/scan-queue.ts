import { useEffect, useRef } from 'react'

/** Mantém a ordem dos bipes enquanto a consulta/gravação aguarda a rede. */
export function useScanQueue(handler: (raw: string) => Promise<unknown> | unknown) {
  const latest = useRef(handler)
  latest.current = handler
  const queue = useRef<string[]>([])
  const running = useRef(false)
  const mounted = useRef(true)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; queue.current = [] } }, [])
  return (raw: string) => {
    queue.current.push(raw)
    if (running.current) return
    running.current = true
    void (async () => {
      try {
        while (queue.current.length && mounted.current) {
          await latest.current(queue.current.shift()!)
          // Permite que a próxima leitura use o estado que a anterior acabou de atualizar.
          await new Promise((resolve) => setTimeout(resolve,0))
        }
      } finally { running.current = false }
    })()
  }
}
