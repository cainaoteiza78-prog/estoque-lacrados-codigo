import { useState } from 'react'
import type { Brand, Perfume } from '../data/contract'
import { useAction, useQuery } from '../data/repo'
import { BrandPicker, NEW_BRAND } from './BrandPicker'
import { NameCheck, useNameCheck } from './NameCheck'
import { StoreLinkPicker } from './StoreLink'
import { Button, Field, Input, Notice } from './ui'

/**
 * Cadastro/edição de perfume (aba Cadastrar perfumes e atalho no lançamento de compra).
 * A marca vem da lista de marcas; se ainda não existir, dá para cadastrar ali mesmo.
 * Perfume novo passa em seguida pela ligação com a loja (IDs das variações da Nuvemshop).
 */
export function PerfumeForm({ initial, brandId: brand0, onSaved }: { initial?: Perfume; brandId?: string; onSaved: (p: Perfume) => void }) {
  const brands = useQuery((r) => r.listBrands(), [])
  const perfumes = useQuery((r) => r.listPerfumes(), [])
  const [brandId, setBrandId] = useState(initial?.brandId ?? brand0 ?? '')
  const [newBrand, setNewBrand] = useState('')
  const [name, setName] = useState(initial?.name ?? '')
  const [active, setActive] = useState(initial?.active ?? true)
  const act = useAction()
  const creatingBrand = brandId === NEW_BRAND
  // marca desativada só aparece se já for a deste perfume
  const options = (brands.data ?? []).filter((b) => b.active || b.id === initial?.brandId)
  // nomes padronizados: marca nova contra todas as marcas; perfume contra os da mesma marca
  const brandCheck = useNameCheck(creatingBrand ? newBrand : '', (brands.data ?? []).map((b) => b.name))
  const nameCheck = useNameCheck(name, creatingBrand ? [] : (perfumes.data ?? []).filter((p) => p.brandId === brandId && p.id !== initial?.id).map((p) => p.name))
  const [brandOk, setBrandOk] = useState(false)
  const [nameOk, setNameOk] = useState(false)
  const [created, setCreated] = useState<Perfume | null>(null)
  const blocked = !!brandCheck.same || (brandCheck.similar.length > 0 && !brandOk) || !!nameCheck.same || (nameCheck.similar.length > 0 && !nameOk)

  const save = () => {
    let saved: Perfume | null = null
    act.run(
      async (r) => {
        let bid = brandId
        if (creatingBrand) {
          const b: Brand = await r.saveBrand({ name: newBrand, active: true })
          bid = b.id
          // se o perfume falhar, a marca já existe: não cria de novo ao tentar outra vez
          setBrandId(b.id)
          setNewBrand('')
        }
        saved = await r.savePerfume({ id: initial?.id, brandId: bid, name, active })
      },
      () => saved && (initial ? onSaved(saved) : setCreated(saved)),
    ).then((ok) => {
      // a marca nova pode ter sido criada mesmo com o perfume recusado: traz para a lista
      if (!ok) brands.reload()
      perfumes.reload()
    })
  }

  if (created) return <StoreLinkPicker perfume={created} skip="Não está na loja" onDone={onSaved} />

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <Field label="Marca">
        {(id) => (
          <BrandPicker id={id} brands={options} value={brandId} onChange={setBrandId} allowNew autoFocus={!initial} />
        )}
      </Field>
      {creatingBrand && (
        <div className="rounded-md bg-brand-50 p-3">
          <Field label="Nome da marca nova">
            {(id) => <Input id={id} value={newBrand} onChange={(e) => setNewBrand(e.target.value)} placeholder="Ex.: Jean Paul Gaultier" autoFocus />}
          </Field>
          <div className="mt-3">
            <NameCheck typed={newBrand} check={brandCheck} sameText={(b) => `Essa marca já está cadastrada como ${b}: escolha ela na lista.`} confirmed={brandOk} onConfirm={setBrandOk} />
          </div>
        </div>
      )}
      <Field label="Nome do perfume">
        {(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Le Male Elixir Parfum" />}
      </Field>
      <NameCheck
        typed={name}
        check={nameCheck}
        sameText={(p) => `${p} já está cadastrado nesta marca.`}
        confirmed={nameOk}
        onConfirm={setNameOk}
      />
      {initial && (
        <label className="flex items-center gap-2.5 text-caption">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="size-4 accent-brand" />
          Ativo (aparece nas buscas e no lançamento de compra)
        </label>
      )}
      {act.error && <Notice>{act.error}</Notice>}
      <Button type="submit" block disabled={act.busy || blocked || !brandId || (creatingBrand && !newBrand.trim()) || !name.trim()}>
        {act.busy ? 'Salvando…' : 'Salvar perfume'}
      </Button>
    </form>
  )
}
