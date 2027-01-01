import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cx } from './ui'

// A impressora solta folhas de 100 × 150 mm, que o dono dobra/corta em 8 etiquetas iguais:
// 2 colunas × 4 linhas de 50 × 37,5 mm, sem margem, com linha tracejada de corte. Na impressão só as folhas aparecem.
export const LABELS_PER_SHEET = 8

const PRINT_CSS = `
@page { size: 100mm 150mm; margin: 0; }
.label-print { display: none; }
@media print {
  html, body { background: #fff !important; }
  body > *:not(.label-print) { display: none !important; }
  .label-print { display: block; }
  .label-print .sheet { display: grid; grid-template-columns: repeat(2, 50mm); grid-template-rows: repeat(4, 37.5mm); width: 100mm; height: 150mm; overflow: hidden; break-after: page; }
  .label-print .sheet:last-child { break-after: auto; }
  .label-print .label { border-radius: 0 !important; box-shadow: none !important; outline: none !important; border: 0.2mm dashed #b5bec8; }
}
`

/** Uma etiqueta de 50 × 37,5 mm (o conteúdo vai empilhado e centralizado). */
export function LabelBox({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cx('label box-border flex h-[37.5mm] w-[50mm] flex-col items-center justify-center overflow-hidden rounded-[1mm] bg-white px-[3mm] py-[2.5mm] text-black shadow-soft outline outline-[0.2mm] outline-line', className)}>
      {children}
    </div>
  )
}

/** Folhas de 100 × 150 mm para a impressão (fora do #root). `labels` já vem com a `key` de cada etiqueta. */
export function PrintSheets({ labels }: { labels: ReactNode[] }) {
  const sheets: ReactNode[][] = []
  for (let i = 0; i < labels.length; i += LABELS_PER_SHEET) sheets.push(labels.slice(i, i + LABELS_PER_SHEET))
  return (
    <>
      <style>{PRINT_CSS}</style>
      {createPortal(
        <div className="label-print">
          {sheets.map((s, i) => (
            <div key={i} className="sheet">
              {s}
            </div>
          ))}
        </div>,
        document.body,
      )}
    </>
  )
}
