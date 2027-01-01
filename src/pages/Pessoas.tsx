import { Crown, KeyRound, Nfc, Plus, UserPlus } from 'lucide-react'
import { useState } from 'react'
import { ROLE_LABEL } from '../components/status'
import { Avatar, Badge, Button, Field, Input, Notice, PageHeader, Select, Sheet, cx } from '../components/ui'
import { normalizeCardUid, PERMISSIONS, ROLE_PRESET, type Permission, type Profile, type Role } from '../data/contract'
import { useAction, useQuery, useRepo } from '../data/repo'
import { fmtDate } from '../lib/format'

const PERM_LABEL: Record<Permission, [string, string]> = {
  buscar: ['Consultar', 'Ver saldo e localização'],
  guardar: ['Guardar e mover', 'Frasco novo na prateleira e troca de posição'],
  retirar: ['Retirar', 'Dar saída de frascos'],
  devolver: ['Devolver ao estoque', 'Registrar a volta de um frasco retirado'],
  compras: ['Compras e etiquetas', 'Lançar compra e imprimir etiquetas'],
  inventario: ['Inventário', 'Conferir posições e aprovar ajustes'],
  cadastros: ['Cadastros', 'Perfumes, fornecedores e posições'],
  historico: ['Histórico e relatórios', 'Ver e exportar todas as movimentações'],
  ver_custo: ['Ver custos', 'Custos, valor em estoque e valores dos relatórios'],
  gerir_usuarios: ['Gerir pessoas', 'Criar pessoas, cartões e mudar permissões'],
}

export function Pessoas() {
  const users = useQuery((r) => r.listUsers(), [])
  const [edit, setEdit] = useState<Profile | 'new' | null>(null)
  const list = [...(users.data ?? [])].sort((a, b) => Number(b.active) - Number(a.active) || ['adm', 'gestor', 'operador'].indexOf(a.role) - ['adm', 'gestor', 'operador'].indexOf(b.role))

  return (
    <div className="rise">
      <PageHeader
        title="Pessoas e cartões"
        action={
          <Button onClick={() => setEdit('new')}>
            <UserPlus size={16} /> Nova pessoa
          </Button>
        }
      />
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {list.map((u) => (
          <button key={u.id} onClick={() => setEdit(u)} className={cx('rounded-lg border border-line bg-white p-4 text-left shadow-soft transition hover:border-brand', !u.active && 'opacity-60')}>
            <div className="flex items-center gap-3">
              <Avatar name={u.name} size="lg" />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 truncate text-section">
                  {u.name} {u.isOwner && <Crown size={14} className="shrink-0 text-accent-ink" />}
                </p>
                <p className="text-caption text-muted">{ROLE_LABEL[u.role]}</p>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {!u.active && <Badge tone="danger">desativado</Badge>}
              <Badge tone="brand">
                <Nfc size={12} /> {u.cards.filter((c) => c.active).length} cartão(ões)
              </Badge>
              {u.username && (
                <Badge>
                  <KeyRound size={12} /> {u.username}
                </Badge>
              )}
              {[...u.permissions].sort().join() !== [...ROLE_PRESET[u.role]].sort().join() &&<Badge tone="accent">permissões ajustadas</Badge>}
            </div>
          </button>
        ))}
      </div>
      <Sheet open={edit != null} onClose={() => setEdit(null)} title={edit === 'new' ? 'Nova pessoa' : edit ? edit.name : ''}>
        {edit != null && <PersonForm key={edit === 'new' ? 'new' : edit.id} initial={edit === 'new' ? undefined : edit} onDone={() => setEdit(null)} />}
      </Sheet>
    </div>
  )
}

function PersonForm({ initial, onDone }: { initial?: Profile; onDone: () => void }) {
  const { me } = useRepo()
  const [name, setName] = useState(initial?.name ?? '')
  const [role, setRole] = useState<Role>(initial?.role ?? 'operador')
  const [perms, setPerms] = useState<Permission[]>(initial?.permissions ?? ROLE_PRESET.operador)
  const [username, setUsername] = useState(initial?.username ?? '')
  const [password, setPassword] = useState('')
  const [cardUid, setCardUid] = useState('')
  const [cardLabel, setCardLabel] = useState('')
  const act = useAction()
  const cardAct = useAction()
  const locked = initial?.isOwner
  const current = useQuery((r) => (initial ? r.listUsers().then((l) => l.find((u) => u.id === initial.id) ?? initial) : Promise.resolve(null)), [initial?.id])
  const cards = current.data?.cards ?? []

  const changeRole = (r: Role) => {
    setRole(r)
    setPerms([...ROLE_PRESET[r]])
    if (r === 'operador') setUsername('')
  }

  let createdId = ''
  const save = () =>
    act.run(
      async (r) => {
        // cartão ocupado: avisa antes de criar a pessoa (senão ela seria criada sem cartão).
        // O servidor só guarda o hash do cartão: quem diz se ele é de alguém é o identifyCard.
        const uid = normalizeCardUid(cardUid)
        if (!initial && uid) {
          if (uid.length < 4) throw new Error('Aproxime o cartão do leitor para capturar o código.')
          const who = await r.identifyCard(uid)
          if (who) throw new Error(who === 'proprio' ? 'Este cartão já é seu.' : 'Este cartão já pertence a outra pessoa.')
        }
        const p = await r.saveUser({ id: initial?.id, name, role, permissions: perms, username: role === 'operador' ? null : username || null, password: password || undefined })
        createdId = p.id
        if (!initial && cardUid.trim()) await r.addCard(p.id, cardUid, cardLabel)
      },
      () => (initial || createdId ? onDone() : undefined),
    )

  const addCard = () =>
    cardAct.run(
      (r) => r.addCard(initial!.id, cardUid, cardLabel),
      () => {
        setCardUid('')
        setCardLabel('')
        current.reload()
      },
    )

  return (
    <div className="space-y-5">
      <Field label="Nome completo">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} autoFocus={!initial} />}</Field>
      <Field label="Perfil" hint={locked ? 'O ADM principal não muda de perfil.' : undefined}>
        {(id) => (
          <Select id={id} value={role} disabled={locked} onChange={(e) => changeRole(e.target.value as Role)}>
            <option value="adm">ADM geral · tudo, inclusive pessoas e custos</option>
            <option value="gestor">Gestor de estoque · tudo do estoque, sem custos e sem pessoas</option>
            <option value="operador">Operador · consultar, guardar/mover e retirar</option>
          </Select>
        )}
      </Field>

      <div>
        <p className="mb-2 text-caption font-semibold">Permissões</p>
        <div className="grid gap-1.5 sm:grid-cols-2">
          {PERMISSIONS.map((p) => {
            const on = perms.includes(p)
            const block = locked || (initial?.id === me?.id && p === 'gerir_usuarios')
            return (
              <label key={p} className={cx('flex cursor-pointer items-start gap-2.5 rounded-md border px-3 py-2 transition', on ? 'border-brand-100 bg-brand-50' : 'border-line', block && 'cursor-not-allowed opacity-70')}>
                <input
                  type="checkbox"
                  checked={on}
                  disabled={block}
                  onChange={() => setPerms((ps) => (on ? ps.filter((x) => x !== p) : [...ps, p]))}
                  className="mt-0.5 size-4 accent-brand"
                />
                <span>
                  <span className="block text-caption font-semibold">{PERM_LABEL[p][0]}</span>
                  <span className="block text-micro text-muted">{PERM_LABEL[p][1]}</span>
                </span>
              </label>
            )
          })}
        </div>
      </div>

      {role !== 'operador' && (
        <div className="grid gap-3 rounded-md bg-surface p-3 sm:grid-cols-2">
          <Field label="Usuário">{(id) => <Input id={id} value={username} onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/\s/g, ''))} autoComplete="off" />}</Field>
          <Field label={initial?.username ? 'Nova senha (deixe vazio para manter)' : 'Senha'}>{(id) => <Input id={id} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />}</Field>
        </div>
      )}

      <div>
        <p className="mb-2 text-caption font-semibold">Cartões NFC</p>
        {initial && (
          <ul className="mb-3 divide-y divide-line rounded-md border border-line">
            {cards.length === 0 && <li className="px-3 py-2.5 text-micro text-muted">Nenhum cartão.</li>}
            {cards.map((c) => (
              <li key={c.id} className="flex items-center gap-3 px-3 py-2">
                <Nfc size={16} className={c.active ? 'text-brand' : 'text-faint'} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-caption font-semibold">{c.label}</span>
                  <span className="num block text-micro text-muted">
                    final {c.uid.replace('…', '')} · desde {fmtDate(c.createdAt)}
                  </span>
                </span>
                {c.active ? (
                  <Button size="sm" variant="danger" onClick={() => cardAct.run((r) => r.setCardActive(initial.id, c.id, false), current.reload)}>
                    Desativar
                  </Button>
                ) : (
                  <Button size="sm" variant="ghost" onClick={() => cardAct.run((r) => r.setCardActive(initial.id, c.id, true), current.reload)}>
                    Reativar
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        <div className="rounded-md border border-dashed border-brand-100 p-3">
          <p className="mb-2 flex items-center gap-1.5 text-micro font-semibold text-brand">
            <Nfc size={14} /> Clique no campo e encoste o cartão novo no leitor
          </p>
          <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
            <Input value={cardUid} onChange={(e) => setCardUid(normalizeCardUid(e.target.value))} onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()} placeholder="Código do cartão" className="num h-11 text-body" aria-label="Código do cartão" />
            <Input value={cardLabel} onChange={(e) => setCardLabel(e.target.value)} placeholder="Apelido (ex.: chaveiro azul)" className="h-11 text-body" aria-label="Apelido do cartão" />
            {initial && (
              <Button onClick={addCard} disabled={!cardUid || cardAct.busy}>
                <Plus size={16} /> Adicionar
              </Button>
            )}
          </div>
          {cardAct.error && (
            <div className="mt-2">
              <Notice>{cardAct.error}</Notice>
            </div>
          )}
        </div>
      </div>

      {act.error && <Notice>{act.error}</Notice>}
      <div className="flex flex-wrap justify-between gap-2 border-t border-line pt-4">
        {initial && !locked && initial.id !== me?.id ? (
          <Button variant={initial.active ? 'danger' : 'secondary'} onClick={() => act.run((r) => r.setUserActive(initial.id, !initial.active), onDone)}>
            {initial.active ? 'Desativar acesso' : 'Reativar acesso'}
          </Button>
        ) : (
          <span />
        )}
        <Button disabled={act.busy || name.trim().length < 3} onClick={save}>
          {initial ? 'Salvar alterações' : 'Criar pessoa'}
        </Button>
      </div>
    </div>
  )
}
