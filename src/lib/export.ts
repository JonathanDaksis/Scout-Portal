export interface Sheet {
  name: string
  rows: Record<string, string | number | null>[]
}

/** Builds an .xlsx workbook (opens directly in Google Sheets / Excel) and downloads it. */
export async function downloadWorkbook(fileName: string, sheets: Sheet[]) {
  // Loaded on demand: SheetJS is large and only needed when exporting.
  const XLSX = await import('xlsx')
  const wb = XLSX.utils.book_new()
  for (const sheet of sheets) {
    const ws = XLSX.utils.json_to_sheet(sheet.rows.length ? sheet.rows : [{ '': '' }])
    const headers = Object.keys(sheet.rows[0] ?? {})
    ws['!cols'] = headers.map((h) => ({
      wch: Math.min(40, Math.max(h.length, ...sheet.rows.map((r) => String(r[h] ?? '').length)) + 2),
    }))
    // Sheet names: max 31 chars, no []:*?/\
    XLSX.utils.book_append_sheet(wb, ws, sheet.name.replace(/[[\]:*?/\\]/g, ' ').slice(0, 31))
  }
  XLSX.writeFile(wb, fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`)
}
