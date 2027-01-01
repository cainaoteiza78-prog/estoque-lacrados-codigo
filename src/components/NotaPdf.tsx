import { Download, ExternalLink, FileText, FileUp, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { INVOICE_MAX_BYTES, type InvoiceFile } from '../data/contract'
import { useQuery } from '../data/repo'
import { Button, IconButton } from './ui'

export const fileSize = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`)

/** Confere na tela o que o servidor também confere: PDF e tamanho. */
function precheck(f: File): string | null {
  const pdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name)
  if (!pdf) return 'Escolha o arquivo da nota em PDF.'
  if (f.size > INVOICE_MAX_BYTES) return `O PDF passa de ${INVOICE_MAX_BYTES / 1024 / 1024} MB. Diminua o arquivo e tente de novo.`
  if (!f.size) return 'O arquivo está vazio.'
  return null
}

/** Botão que abre o seletor de arquivo (só PDF). */
export function PdfButton({ label, onPick, onError, variant = 'secondary', disabled }: { label: string; onPick: (f: File) => void; onError: (msg: string | null) => void; variant?: 'secondary' | 'ghost' | 'primary'; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        className="sr-only"
        tabIndex={-1}
        aria-label={label}
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = '' // escolher o mesmo arquivo de novo também dispara
          if (!f) return
          const err = precheck(f)
          onError(err)
          if (!err) onPick(f)
        }}
      />
      <Button variant={variant} size="sm" disabled={disabled} onClick={() => input.current?.click()}>
        <FileUp size={15} /> {label}
      </Button>
    </>
  )
}

/** Linha com o PDF (nome, tamanho) e as ações. */
export function PdfRow({ name, size, meta, href, onRemove, children }: { name: string; size: number; meta?: string; href?: string | null; onRemove?: () => void; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-md border border-line bg-white px-3 py-2.5">
      <FileText className="shrink-0 text-brand" size={22} />
      <div className="min-w-[140px] flex-1">
        <p className="truncate text-caption font-semibold" title={name}>
          {name}
        </p>
        <p className="num text-micro text-muted">
          {fileSize(size)}
          {meta ? ` · ${meta}` : ''}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {href && (
          <>
            <a href={href} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-micro font-bold text-brand hover:bg-brand-50">
              <ExternalLink size={14} /> Abrir
            </a>
            <a href={href} download={name} className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-micro font-bold text-brand hover:bg-brand-50">
              <Download size={14} /> Baixar
            </a>
          </>
        )}
        {children}
        {onRemove && (
          <IconButton label="Tirar o PDF" onClick={onRemove} className="size-9 hover:text-danger">
            <Trash2 size={15} />
          </IconButton>
        )}
      </div>
    </div>
  )
}

/** Endereço local do PDF já anexado ao lote (para abrir e baixar). */
export function useInvoiceUrl(lotId: string, file: InvoiceFile | null) {
  const blob = useQuery((r) => (file ? r.getInvoiceFile(lotId) : Promise.resolve(null)), [lotId, file?.uploadedAt])
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!blob.data) return setUrl(null)
    const u = URL.createObjectURL(blob.data)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [blob.data])
  return { url, error: blob.error }
}
