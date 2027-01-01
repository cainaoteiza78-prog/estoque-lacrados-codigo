import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { DELETE_REASON_MIN, type Lot, type Repository } from '../data/contract'
import { useAction } from '../data/repo'
import { plural } from '../lib/format'
import { Button, Field, Notice, Sheet, Textarea } from './ui'

/**
 * Apagar compra (rascunho ou pendente): pede o porquê antes.
 * O mínimo de letras é regra do servidor e não aparece na tela: o botão só acende quando há explicação.
 */
export function DeleteLotSheet({ lot, open, onClose, onDeleted }: { lot: Lot; open: boolean; onClose: () => void; onDeleted: () => void }) {
  const [why, setWhy] = useState('')
  const act = useAction()
  const stored = lot.bottleCount - lot.waitingCount
  const ready = why.trim().replace(/\s+/g, ' ').length >= DELETE_REASON_MIN
  const close = () => {
    setWhy('')
    act.setError(null)
    onClose()
  }
  return (
    <Sheet open={open} onClose={close} title={`Apagar a compra ${lot.code}`}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (ready) act.run((r) => r.deleteLot(lot.id, why), onDeleted)
        }}
      >
        <p className="text-caption text-muted">
          A compra {lot.code} ({lot.supplierName}, {plural(lot.bottleCount, 'frasco', 'frascos')}) sai do sistema, com os códigos dela. Não dá para desfazer.
        </p>
        {lot.status === 'pendente' && (
          <Notice>
            As etiquetas desta compra já foram impressas e deixam de valer.
            {stored > 0 && ` ${stored === 1 ? '1 frasco já guardado sai' : `${stored} frascos já guardados ou retirados saem`} do estoque do sistema, com o histórico deles.`}
          </Notice>
        )}
        <Field label="Por que esta compra está sendo apagada?">
          {(id) => <Textarea id={id} value={why} onChange={(e) => setWhy(e.target.value)} className="min-h-24" placeholder="Ex.: lancei o fornecedor errado e vou lançar de novo" />}
        </Field>
        {act.error && <Notice>{act.error}</Notice>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" onClick={close}>
            Cancelar
          </Button>
          <Button type="submit" variant="danger" disabled={!ready || act.busy}>
            <Trash2 size={16} /> {act.busy ? 'Apagando…' : 'Apagar compra'}
          </Button>
        </div>
      </form>
    </Sheet>
  )
}

/** Confirmação curta para apagar um cadastro (marca, perfume, fornecedor). */
export function ConfirmDelete({
  title,
  text,
  open,
  onClose,
  run,
  onDone,
}: {
  title: string
  text: React.ReactNode
  open: boolean
  onClose: () => void
  run: (r: Repository) => Promise<unknown>
  onDone?: () => void
}) {
  const act = useAction()
  const close = () => {
    act.setError(null)
    onClose()
  }
  return (
    <Sheet open={open} onClose={close} title={title}>
      <div className="space-y-4">
        <p className="text-caption text-muted">{text}</p>
        {act.error && <Notice>{act.error}</Notice>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" onClick={close}>
            Cancelar
          </Button>
          <Button variant="danger" disabled={act.busy} onClick={() => act.run(run, () => (onDone ?? onClose)())}>
            <Trash2 size={16} /> {act.busy ? 'Apagando…' : 'Apagar'}
          </Button>
        </div>
      </div>
    </Sheet>
  )
}
