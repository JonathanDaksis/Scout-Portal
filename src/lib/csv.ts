/** Minimal CSV parser: handles quotes, escaped quotes, commas/semicolons/tabs, CRLF. */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^﻿/, '')
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? ''
  const delimiter = [',', ';', '\t'].reduce((best, d) =>
    firstLine.split(d).length > firstLine.split(best).length ? d : best, ',')

  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]
    if (inQuotes) {
      if (ch === '"' && clean[i + 1] === '"') { field += '"'; i++ }
      else if (ch === '"') inQuotes = false
      else field += ch
    } else if (ch === '"') inQuotes = true
    else if (ch === delimiter) { row.push(field); field = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++
      row.push(field); rows.push(row); row = []; field = ''
    } else field += ch
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row) }

  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c !== ''))
}

export interface ChildImportRow {
  full_name: string
  section: string
  patrol: string
  phone: string
}

/**
 * Expects columns: name, section, patrol, phone (header row optional; order fixed).
 * Returns parsed rows plus line-numbered errors.
 */
export function parseChildrenCsv(text: string): { rows: ChildImportRow[]; errors: string[] } {
  const table = parseCsv(text)
  const errors: string[] = []
  const rows: ChildImportRow[] = []
  const looksLikeHeader = (r: string[]) => /name|اسم/i.test(r[0] ?? '') && /section|قسم|فرقة/i.test(r[1] ?? '')
  const start = table.length && looksLikeHeader(table[0]) ? 1 : 0

  table.slice(start).forEach((r, i) => {
    const line = i + start + 1
    const [full_name = '', section = '', patrol = '', phone = ''] = r
    if (!full_name) errors.push(`Line ${line}: missing name`)
    else if (!section) errors.push(`Line ${line}: missing section`)
    else rows.push({ full_name, section, patrol, phone })
  })
  return { rows, errors }
}
