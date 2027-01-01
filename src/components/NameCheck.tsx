import { AlertTriangle, Info } from 'lucide-react'
import { formatName, nameKey, similarName } from '../data/contract'

/**
 * O que acontece com o nome digitado: a forma padrão que vai ser salva,
 * o mesmo nome já cadastrado (outra grafia) e nomes parecidos (possível erro de digitação).
 * Com parecidos, a tela só salva depois de marcar "É outro".
 */
export function useNameCheck(typed: string, others: string[]) {
  const name = formatName(typed)
  const key = nameKey(name)
  const same = key ? others.find((n) => nameKey(n) === key) : undefined
  const similar = key && !same ? [...new Set(others.filter((n) => similarName(n, name)))] : []
  return { name, same, similar }
}

export function NameCheck({
  typed,
  check,
  sameText,
  confirmed,
  onConfirm,
}: {
  typed: string
  check: ReturnType<typeof useNameCheck>
  /** o que dizer quando o mesmo nome já existe com outra grafia */
  sameText: (existing: string) => string | null
  confirmed: boolean
  onConfirm: (v: boolean) => void
}) {
  const { name, same, similar } = check
  const reformatted = !!name && name !== typed.trim()
  const sameMsg = same ? sameText(same) : null
  if (!reformatted && !sameMsg && !similar.length) return null
  return (
    <div className="-mt-2 space-y-2">
      {reformatted && !same && (
        <p className="flex items-start gap-1.5 text-micro text-muted">
          <Info size={13} className="mt-px shrink-0" />
          <span>
            Vai ficar salvo assim: <b className="text-ink">{name}</b>
          </span>
        </p>
      )}
      {sameMsg && (
        <p className="flex items-start gap-1.5 text-micro text-brand">
          <Info size={13} className="mt-px shrink-0" />
          <span>{sameMsg}</span>
        </p>
      )}
      {similar.length > 0 && (
        <div className="rounded-md bg-accent-50 p-3 text-caption text-ink">
          <p className="flex items-start gap-1.5 font-semibold">
            <AlertTriangle size={15} className="mt-0.5 shrink-0 text-accent-ink" />
            <span>
              Já existe com nome parecido: <b>{similar.join(', ')}</b>. Se for o mesmo, use o que já está cadastrado.
            </span>
          </p>
          <label className="mt-2 flex items-center gap-2 text-micro font-semibold">
            <input type="checkbox" checked={confirmed} onChange={(e) => onConfirm(e.target.checked)} className="size-4 accent-brand" />
            É outro, não é nenhum desses
          </label>
        </div>
      )}
    </div>
  )
}
