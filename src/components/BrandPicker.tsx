import { ChevronDown, Plus } from 'lucide-react'
import { useId, useMemo, useRef, useState } from 'react'
import type { Brand } from '../data/contract'
import { cx } from './ui'

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim()

/** valor devolvido quando a pessoa escolhe "Cadastrar marca nova" */
export const NEW_BRAND = '__nova__'

/**
 * Marca por digitação: escreve parte do nome, a lista mostra as parecidas e a pessoa escolhe
 * (clique, ou setas + Enter). Quem começa com o que foi digitado vem primeiro.
 * `value` é o id da marca ('' = nenhuma, NEW_BRAND = cadastrar nova).
 */
export function BrandPicker({
  id,
  brands,
  value,
  onChange,
  allowNew = false,
  invalid = false,
  autoFocus = false,
  className,
  inputClassName,
}: {
  id?: string
  brands: Brand[]
  value: string
  onChange: (brandId: string) => void
  /** mostra "+ Cadastrar marca nova" no fim da lista */
  allowNew?: boolean
  invalid?: boolean
  autoFocus?: boolean
  className?: string
  /** ex.: 'h-11 text-body' para caber na linha da compra */
  inputClassName?: string
}) {
  const auto = useId()
  const inputId = id ?? auto
  const listId = `${inputId}-lista`
  const selected = brands.find((b) => b.id === value)
  const label = value === NEW_BRAND ? 'Cadastrar marca nova' : (selected?.name ?? '')
  const [text, setText] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [hi, setHi] = useState(0)
  const listRef = useRef<HTMLUListElement>(null)

  const typed = text ?? ''
  const options = useMemo(() => {
    const q = norm(typed)
    const all = brands.map((b) => ({ b, n: norm(b.name) }))
    if (!q) return all.map((x) => x.b)
    const words = q.split(/\s+/)
    return all
      .filter((x) => words.every((w) => x.n.includes(w)))
      .sort((a, c) => Number(!a.n.startsWith(q)) - Number(!c.n.startsWith(q)) || a.n.localeCompare(c.n))
      .map((x) => x.b)
  }, [brands, typed])
  const items: { id: string; name: string }[] = [...options, ...(allowNew ? [{ id: NEW_BRAND, name: '+ Cadastrar marca nova' }] : [])]

  const pick = (bid: string) => {
    onChange(bid)
    setText(null)
    setOpen(false)
  }
  const move = (d: number) => {
    if (!open) return setOpen(true)
    const next = Math.max(0, Math.min(items.length - 1, hi + d))
    setHi(next)
    listRef.current?.children[next]?.scrollIntoView({ block: 'nearest' })
  }

  return (
    <div className={cx('relative', className)}>
      <input
        id={inputId}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-invalid={invalid}
        autoComplete="off"
        autoFocus={autoFocus}
        value={text ?? label}
        placeholder="Digite a marca"
        onFocus={(e) => {
          e.target.select()
          setHi(0)
          setOpen(true)
        }}
        onClick={() => setOpen(true)}
        onChange={(e) => {
          setText(e.target.value)
          setHi(0)
          setOpen(true)
        }}
        onBlur={() => {
          // texto que não virou escolha volta para a marca escolhida
          setText(null)
          setOpen(false)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') (e.preventDefault(), move(1))
          else if (e.key === 'ArrowUp') (e.preventDefault(), move(-1))
          else if (e.key === 'Enter') {
            if (open && items[hi]) {
              e.preventDefault()
              pick(items[hi].id)
            }
          } else if (e.key === 'Escape' && open) {
            e.stopPropagation()
            setText(null)
            setOpen(false)
          }
        }}
        className={cx(
          'block h-12 w-full rounded-md border bg-white pl-3.5 pr-9 text-base text-ink outline-none transition placeholder:text-faint focus:border-brand focus:ring-3 focus:ring-brand/15',
          invalid ? 'border-danger' : 'border-line',
          inputClassName,
        )}
      />
      <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted" />
      {open && (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          // não deixa o input perder o foco antes do clique escolher
          onMouseDown={(e) => e.preventDefault()}
          className="absolute left-0 right-0 top-full z-30 mt-1 max-h-64 overflow-y-auto rounded-md border border-line bg-white py-1 shadow-card"
        >
          {items.length === (allowNew ? 1 : 0) && <li className="px-4 py-2.5 text-caption text-muted">Nenhuma marca com “{typed.trim()}”</li>}
          {items.map((it, i) => (
            <li
              key={it.id}
              role="option"
              aria-selected={it.id === value}
              onMouseEnter={() => setHi(i)}
              onClick={() => pick(it.id)}
              className={cx(
                'flex min-h-10 cursor-pointer items-center gap-2 px-4 text-body',
                i === hi && 'bg-brand-50',
                it.id === value && 'font-semibold text-brand',
                it.id === NEW_BRAND && 'border-t border-line text-caption font-semibold text-brand',
              )}
            >
              {it.id === NEW_BRAND ? (
                <>
                  <Plus size={14} /> Cadastrar marca nova
                </>
              ) : (
                it.name
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
