
type Cell = string | number | null

export interface SheetSpec {
  sheet: string
  header: string[]
  rows: Cell[][]
  widths?: number[]
}

/** Gera e baixa um .xlsx com uma aba por relatório. */
export async function exportXlsx(fileName: string, sheets: SheetSpec[]) {
  const { default: writeExcelFile } = await import('write-excel-file/browser')
  await writeExcelFile(
    sheets.map((s) => ({
      sheet: s.sheet,
      data: [s.header.map((h) => ({ value: h, fontWeight: 'bold' as const })), ...s.rows],
      columns: s.widths?.map((width) => ({ width })),
      stickyRowsCount: 1,
    })),
  ).toFile(fileName)
}
