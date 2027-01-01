import { Printer } from 'lucide-react'
import { useNavigate } from 'react-router'
import { useRepo } from '../data/repo'
import { cx } from './ui'

/**
 * Ícone pequeno para imprimir UMA etiqueta (frasco ou posição). Discreto de propósito:
 * é para repor etiqueta perdida, não para o dia a dia. Só aparece para quem imprime (compras).
 */
export function PrintOne({ frasco, pos, className }: { frasco?: string; pos?: string; className?: string }) {
  const { can } = useRepo()
  const navigate = useNavigate()
  if (!can('compras')) return null
  const what = frasco ? `do frasco ${frasco}` : `da posição ${pos}`
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        navigate(frasco ? `/etiquetas?frasco=${encodeURIComponent(frasco)}` : `/etiquetas?pos=${encodeURIComponent(pos ?? '')}`)
      }}
      aria-label={`Imprimir etiqueta ${what}`}
      title={`Imprimir etiqueta ${what}`}
      className={cx('grid size-8 shrink-0 place-items-center rounded-full text-faint transition hover:bg-brand-50 hover:text-brand', className)}
    >
      <Printer size={14} />
    </button>
  )
}
