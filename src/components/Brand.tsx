import { cx } from './ui'

/** Monograma da marca + nome do sistema. */
export function Brand({ onDark = false, className }: { onDark?: boolean; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-2.5', className)}>
      <img src="./logo.svg" alt="" width={36} height={36} className="size-9 object-contain" />
      <span className={cx('leading-none', onDark ? 'text-white' : 'text-brand')}>
        <span className="block text-[0.9375rem] font-medium tracking-wide">Marca Demo</span>
        <span className={cx('mt-1 block text-micro font-semibold uppercase tracking-[0.18em]', onDark ? 'text-accent' : 'text-accent-ink')}>Lacrados</span>
      </span>
    </span>
  )
}
