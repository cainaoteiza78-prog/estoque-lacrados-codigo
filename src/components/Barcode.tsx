import JsBarcode from 'jsbarcode'
import { useEffect, useRef } from 'react'

/** Code 128 em SVG. `module` = largura da barra mais fina (a impressão escala pelo CSS). */
export function Barcode({ value, height = 48, module = 2, className }: { value: string; height?: number; module?: number; className?: string }) {
  const ref = useRef<SVGSVGElement>(null)
  useEffect(() => {
    if (!ref.current) return
    try {
      JsBarcode(ref.current, value, { format: 'CODE128', displayValue: false, margin: 0, height, width: module, background: 'transparent' })
    } catch {
      /* código inválido: fica vazio */
    }
  }, [value, height, module])
  return <svg ref={ref} className={className} shapeRendering="crispEdges" role="img" aria-label={`Código de barras ${value}`} />
}
