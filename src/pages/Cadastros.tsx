import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Navigate, useSearchParams } from 'react-router'
import { ConfirmDelete } from '../components/Apagar'
import { Badge, Button, Card, Field, IconButton, Input, Notice, PageHeader, Segmented, Sheet } from '../components/ui'
import type { Supplier } from '../data/contract'
import { useAction, useQuery } from '../data/repo'
import { Posicoes } from './Posicoes'

type Tab = 'fornecedores' | 'posicoes'

export function Cadastros() {
  const [params, setParams] = useSearchParams()
  const aba = params.get('aba')
  // perfumes e marcas ganharam aba própria (Cadastrar perfumes)
  if (aba === 'perfumes') return <Navigate to="/perfumes" replace />
  const tab: Tab = aba === 'posicoes' ? 'posicoes' : 'fornecedores'
  return (
    <div className="rise">
      <PageHeader
        title="Cadastros"
      />
      <Segmented
        className="mb-5"
        value={tab}
        onChange={(v) => setParams({ aba: v }, { replace: true })}
        options={[
          { value: 'fornecedores', label: 'Fornecedores' },
          { value: 'posicoes', label: 'Posições e etiquetas' },
        ]}
      />
      {tab === 'fornecedores' && <Fornecedores />}
      {tab === 'posicoes' && <Posicoes />}
    </div>
  )
}

function Fornecedores() {
  const list = useQuery((r) => r.listSuppliers(), [])
  const [edit, setEdit] = useState<Supplier | 'new' | null>(null)
  const [del, setDel] = useState<Supplier | null>(null)
  return (
    <Card className="max-w-2xl p-0">
      <div className="flex items-center justify-between gap-3 border-b border-line p-3 pl-5">
        <span />
        <Button onClick={() => setEdit('new')}>
          <Plus size={16} /> Novo fornecedor
        </Button>
      </div>
      <ul className="divide-y divide-line">
        {list.data?.map((s) => (
          <li key={s.id} className="flex items-center gap-3 px-5 py-2.5">
            <span className="flex-1 text-caption font-semibold">{s.name}</span>
            {!s.active && <Badge>inativo</Badge>}
            <IconButton label={`Editar ${s.name}`} onClick={() => setEdit(s)}>
              <Pencil size={16} />
            </IconButton>
            <IconButton label={`Apagar ${s.name}`} onClick={() => setDel(s)} className="hover:text-danger">
              <Trash2 size={16} />
            </IconButton>
          </li>
        ))}
      </ul>
      <Sheet open={edit != null} onClose={() => setEdit(null)} title={edit === 'new' ? 'Novo fornecedor' : 'Editar fornecedor'}>
        {edit != null && <SupplierForm key={edit === 'new' ? 'new' : edit.id} initial={edit === 'new' ? undefined : edit} onDone={() => setEdit(null)} />}
      </Sheet>
      {del && (
        <ConfirmDelete
          key={del.id}
          open
          title="Apagar fornecedor"
          text={
            <>
              Apagar o fornecedor <b className="text-ink">{del.name}</b> do cadastro?
            </>
          }
          run={(r) => r.removeSupplier(del.id)}
          onClose={() => setDel(null)}
        />
      )}
    </Card>
  )
}

function SupplierForm({ initial, onDone }: { initial?: Supplier; onDone: () => void }) {
  const [name, setName] = useState(initial?.name ?? '')
  const [active, setActive] = useState(initial?.active ?? true)
  const act = useAction()
  return (
    <div className="space-y-4">
      <Field label="Nome">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} autoFocus />}</Field>
      <label className="flex items-center gap-2.5 text-caption">
        <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="size-4 accent-brand" /> Ativo
      </label>
      {act.error && <Notice>{act.error}</Notice>}
      <Button block disabled={!name.trim() || act.busy} onClick={() => act.run((r) => r.saveSupplier({ id: initial?.id, name, active }), onDone)}>
        Salvar
      </Button>
    </div>
  )
}
