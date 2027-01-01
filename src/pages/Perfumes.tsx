import { FileSpreadsheet, Pencil, Plus, Search, Store, Tag, Trash2, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { ConfirmDelete } from '../components/Apagar'
import { NameCheck, useNameCheck } from '../components/NameCheck'
import { PerfumeForm } from '../components/PerfumeForm'
import { StoreBadge, StoreLinkPicker } from '../components/StoreLink'
import { Badge, Button, Card, Empty, Field, IconButton, Input, Modelagem, Notice, PageHeader, SectionTitle, Sheet, Skeleton, cx } from '../components/ui'
import type { Brand, Perfume } from '../data/contract'
import { useAction, useQuery } from '../data/repo'
import { plural } from '../lib/format'

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()

/**
 * Aba Cadastrar perfumes: dois cadastros.
 * Marca (ex.: Jean Paul Gaultier) e perfume daquela marca (ex.: Le Male Elixir, 125 ml, Parfum).
 * O lançamento de compra escolhe daqui.
 */
export function Perfumes() {
  const brands = useQuery((r) => r.listBrands(), [])
  const perfumes = useQuery((r) => r.listPerfumes(), [])
  const [brandFilter, setBrandFilter] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [editBrand, setEditBrand] = useState<Brand | 'new' | null>(null)
  const [editPerfume, setEditPerfume] = useState<Perfume | 'new' | null>(null)
  const [delBrand, setDelBrand] = useState<Brand | null>(null)
  const [delPerfume, setDelPerfume] = useState<Perfume | null>(null)
  const [storeFor, setStoreFor] = useState<Perfume | null>(null)

  const countBy = useMemo(() => {
    const m = new Map<string, number>()
    perfumes.data?.forEach((p) => m.set(p.brandId, (m.get(p.brandId) ?? 0) + 1))
    return m
  }, [perfumes.data])
  const rows = useMemo(() => {
    const w = norm(q).split(/\s+/).filter(Boolean)
    return (perfumes.data ?? []).filter(
      (p) => (!brandFilter || p.brandId === brandFilter) && w.every((x) => norm(`${p.brand} ${p.name}`).includes(x)),
    )
  }, [perfumes.data, q, brandFilter])
  const filterName = brands.data?.find((b) => b.id === brandFilter)?.name

  return (
    <div className="rise">
      <PageHeader
        title="Cadastrar perfumes"
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setEditBrand('new')}>
              <Tag size={16} /> Nova marca
            </Button>
            <Button onClick={() => setEditPerfume('new')}>
              <Plus size={16} /> Novo perfume
            </Button>
          </div>
        }
      />

      <div className="grid items-start gap-6 lg:grid-cols-[300px_minmax(0,1fr)] [&>*]:min-w-0">
        <section>
          <SectionTitle>Marcas</SectionTitle>
          <Card className="p-0">
            {brands.loading && !brands.data ? (
              <Skeleton className="m-4 h-40" />
            ) : !brands.data?.length ? (
              <p className="px-5 py-8 text-center text-caption text-muted">Nenhuma marca cadastrada.</p>
            ) : (
              <ul className="max-h-[560px] divide-y divide-line overflow-y-auto">
                {brands.data.map((b) => (
                  <li key={b.id} className={cx('flex items-center gap-2 pl-2 pr-1', brandFilter === b.id && 'bg-brand-50')}>
                    <button
                      type="button"
                      onClick={() => setBrandFilter(brandFilter === b.id ? null : b.id)}
                      aria-pressed={brandFilter === b.id}
                      className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-md px-3 text-left text-caption hover:text-brand"
                      title="Ver só os perfumes desta marca"
                    >
                      <span className={cx('min-w-0 flex-1 truncate font-semibold', !b.active && 'text-muted')}>{b.name}</span>
                      {!b.active && <Badge>desativada</Badge>}
                      <span className="num shrink-0 text-micro text-muted">{countBy.get(b.id) ?? 0}</span>
                    </button>
                    <IconButton label={`Editar marca ${b.name}`} onClick={() => setEditBrand(b)} className="size-9">
                      <Pencil size={14} />
                    </IconButton>
                    <IconButton label={`Apagar marca ${b.name}`} onClick={() => setDelBrand(b)} className="size-9 hover:text-danger">
                      <Trash2 size={14} />
                    </IconButton>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </section>

        <section>
          <SectionTitle>Perfumes</SectionTitle>
          <Card className="p-0">
            <div className="flex flex-wrap items-center gap-3 border-b border-line p-3">
              <label className="flex h-11 min-w-[200px] flex-1 items-center gap-2 rounded-md border border-line px-3 focus-within:border-brand">
                <Search size={16} className="text-faint" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Buscar entre ${perfumes.data?.length ?? ''} perfumes`} aria-label="Buscar perfume" className="min-w-0 flex-1 bg-transparent text-body outline-none" />
              </label>
              {filterName && (
                <button onClick={() => setBrandFilter(null)} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-accent-50 px-3 text-micro font-bold text-accent-ink ring-1 ring-accent">
                  Só {filterName} <X size={13} />
                </button>
              )}
            </div>
            {perfumes.loading && !perfumes.data ? (
              <Skeleton className="m-4 h-60" />
            ) : !rows.length ? (
              <div className="p-4">
                <Empty title={filterName ? `Nenhum perfume da ${filterName}` : 'Nenhum perfume encontrado'}>
                  {filterName ? 'Cadastre o primeiro em Novo perfume.' : 'Confira a busca.'}
                </Empty>
              </div>
            ) : (
              <ul className="max-h-[560px] divide-y divide-line overflow-y-auto">
                {rows.map((p) => (
                  <li key={p.id} className="flex items-center gap-3 px-5 py-2.5">
                    <span className="min-w-0 flex-1 text-caption">
                      <span className="block truncate font-semibold">
                        {p.name}
                      </span>
                      <span className="block text-micro text-muted">{p.brand}</span>
                    </span>
                    {!p.active && <Badge>inativo</Badge>}
                    <StoreBadge perfume={p} />
                    <IconButton label={p.store ? `Loja: ${p.name}` : `Ligar ${p.name} à loja`} onClick={() => setStoreFor(p)} className={p.store ? 'text-success' : 'text-warning'}>
                      <Store size={16} />
                    </IconButton>
                    <IconButton label={`Editar ${p.name}`} onClick={() => setEditPerfume(p)}>
                      <Pencil size={16} />
                    </IconButton>
                    <IconButton label={`Apagar ${p.name}`} onClick={() => setDelPerfume(p)} className="hover:text-danger">
                      <Trash2 size={16} />
                    </IconButton>
                  </li>
                ))}
              </ul>
            )}
            {rows.length > 0 && <p className="border-t border-line px-5 py-2 text-micro text-muted">{plural(rows.length, 'perfume', 'perfumes')}</p>}
          </Card>

          <Modelagem label="Importar catálogo · para a carga inicial" className="mt-6">
            <div className="flex gap-3">
              <FileSpreadsheet className="shrink-0 text-brand" size={22} />
              <div>
                <p className="text-caption font-semibold">Importar planilha de perfumes</p>
              </div>
            </div>
          </Modelagem>
        </section>
      </div>

      <Sheet open={editBrand != null} onClose={() => setEditBrand(null)} title={editBrand === 'new' ? 'Nova marca' : 'Editar marca'}>
        {editBrand != null && (
          <BrandForm key={editBrand === 'new' ? 'new' : editBrand.id} initial={editBrand === 'new' ? undefined : editBrand} brands={brands.data ?? []} perfumes={editBrand === 'new' ? 0 : (countBy.get(editBrand.id) ?? 0)} onDone={() => setEditBrand(null)} />
        )}
      </Sheet>
      <Sheet open={editPerfume != null} onClose={() => setEditPerfume(null)} title={editPerfume === 'new' ? 'Novo perfume' : 'Editar perfume'}>
        {editPerfume != null && (
          <PerfumeForm
            key={editPerfume === 'new' ? 'new' : editPerfume.id}
            initial={editPerfume === 'new' ? undefined : editPerfume}
            brandId={brandFilter ?? undefined}
            onSaved={() => setEditPerfume(null)}
          />
        )}
      </Sheet>
      <Sheet open={storeFor != null} onClose={() => setStoreFor(null)} title="Ligar à loja">
        {storeFor != null && <StoreLinkPicker key={storeFor.id} perfume={storeFor} onDone={(p) => setStoreFor(p)} />}
      </Sheet>
      {delBrand && (
        <ConfirmDelete
          key={delBrand.id}
          open
          title="Apagar marca"
          text={
            <>
              Apagar a marca <b className="text-ink">{delBrand.name}</b> do cadastro?
            </>
          }
          run={(r) => r.removeBrand(delBrand.id)}
          onDone={() => {
            if (brandFilter === delBrand.id) setBrandFilter(null)
            setDelBrand(null)
          }}
          onClose={() => setDelBrand(null)}
        />
      )}
      {delPerfume && (
        <ConfirmDelete
          key={delPerfume.id}
          open
          title="Apagar perfume"
          text={
            <>
              Apagar{' '}
              <b className="text-ink">
                {delPerfume.brand} {delPerfume.name}
              </b>{' '}
              do cadastro?
            </>
          }
          run={(r) => r.removePerfume(delPerfume.id)}
          onClose={() => setDelPerfume(null)}
        />
      )}
    </div>
  )
}

function BrandForm({ initial, brands, perfumes, onDone }: { initial?: Brand; brands: Brand[]; perfumes: number; onDone: () => void }) {
  const [name, setName] = useState(initial?.name ?? '')
  const [active, setActive] = useState(initial?.active ?? true)
  const [confirmed, setConfirmed] = useState(false)
  const act = useAction()
  const check = useNameCheck(name, brands.filter((b) => b.id !== initial?.id).map((b) => b.name))
  const renamed = initial && check.name !== initial.name
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        act.run((r) => r.saveBrand({ id: initial?.id, name, active }), onDone)
      }}
    >
      <Field label="Nome da marca">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Jean Paul Gaultier" autoFocus />}</Field>
      <NameCheck typed={name} check={check} sameText={(b) => `Essa marca já está cadastrada como ${b}.`} confirmed={confirmed} onConfirm={setConfirmed} />
      {initial && (
        <label className="flex items-center gap-2.5 text-caption">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="size-4 accent-brand" />
          Ativa (aparece na lista ao cadastrar perfume)
        </label>
      )}
      {renamed && perfumes > 0 && <Notice tone="brand">O nome novo aparece nos {plural(perfumes, 'perfume', 'perfumes')} desta marca.</Notice>}
      {act.error && <Notice>{act.error}</Notice>}
      <Button type="submit" block disabled={act.busy || !name.trim() || !!check.same || (check.similar.length > 0 && !confirmed)}>
        {act.busy ? 'Salvando…' : 'Salvar marca'}
      </Button>
    </form>
  )
}
