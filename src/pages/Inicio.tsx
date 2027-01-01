import { ArrowDownToLine, ArrowLeftRight } from 'lucide-react'
import { Link } from 'react-router'
import { cx } from '../components/ui'
import { useRepo } from '../data/repo'

/**
 * Primeira tela depois do cartão: só o que a pessoa faz de pé, na frente da
 * prateleira. Tudo o mais (estoque, mapa, devolução, compras) fica no menu.
 */
export function Inicio() {
  const { me, can } = useRepo()
  const first = me!.name.split(' ')[0]

  const actions = [
    { to: '/guardar', label: 'Guardar', hint: 'Frasco novo na prateleira', icon: ArrowDownToLine, tone: 'brand' as const },
    { to: '/guardar?modo=mover', label: 'Mover', hint: 'Trocar de posição', icon: ArrowLeftRight, tone: 'white' as const },
  ]

  return (
    <div className="rise mx-auto flex max-w-3xl flex-col justify-center gap-8 py-6 lg:min-h-[60vh]">
      <div>
        <p className="text-caption text-muted">Olá, {first}</p>
        <h1 className="text-display text-ink">O que você vai fazer?</h1>
      </div>

      {can('guardar') ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {actions.map((a) => (
            <Link
              key={a.to}
              to={a.to}
              className={cx(
                'group flex min-h-[184px] flex-col justify-between rounded-lg p-6 transition hover:-translate-y-0.5',
                a.tone === 'brand' ? 'bg-brand text-white shadow-brand' : 'border border-line bg-white text-brand shadow-soft',
              )}
            >
              <a.icon size={36} />
              <span>
                <span className="block text-display leading-tight">{a.label}</span>
                <span className={cx('text-caption', a.tone === 'brand' ? 'text-white/75' : 'text-muted')}>{a.hint}</span>
              </span>
            </Link>
          ))}
        </div>
      ) : (
        <p className="text-body text-muted">Seu acesso não guarda nem move frascos. Use o menu ao lado.</p>
      )}
    </div>
  )
}
