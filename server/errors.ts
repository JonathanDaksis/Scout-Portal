export class HttpError extends Error {
  constructor(public status: 400 | 401 | 403 | 404 | 409 | 415 | 503, message: string) {
    super(message)
  }
}

export const badRequest = (msg: string) => new HttpError(400, msg)
export const notFound = (what = 'Not found') => new HttpError(404, what)
export const forbidden = (msg = 'Only the admin can do this') => new HttpError(403, msg)

// ── tiny input validators ─────────────────────────────────────────

export function str(v: unknown, field: string, { required = true, max = 200 } = {}): string {
  const s = typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim()
  if (required && !s) throw badRequest(`${field} is required`)
  if (s.length > max) throw badRequest(`${field} is too long`)
  return s
}

export function optStr(v: unknown, field: string, max = 500): string | null {
  return str(v, field, { required: false, max }) || null
}

export function int(v: unknown, field: string, { min = -100000, max = 100000 } = {}): number {
  const n = typeof v === 'number' ? v : Number(v)
  if (!Number.isInteger(n) || n < min || n > max) throw badRequest(`${field} must be a whole number`)
  return n
}

export function bool(v: unknown, field: string): boolean {
  if (typeof v !== 'boolean') throw badRequest(`${field} must be true or false`)
  return v
}

export function date(v: unknown, field: string): string {
  const s = str(v, field)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s))) throw badRequest(`${field} must be a date`)
  return s
}
