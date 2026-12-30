// Pure scoring helpers (no network) — covered by scoring.test.ts.

export function ratingPoints(stars: number, pointsPerStar: number): number {
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) throw new Error('Stars must be 1–5')
  return stars * pointsPerStar
}

export function sumPoints(entries: { points: number }[]): number {
  return entries.reduce((total, e) => total + e.points, 0)
}

/** Percentage 0–100 rounded, or null when no meetings were held. */
export function attendancePct(held: number, attended: number): number | null {
  if (held <= 0) return null
  return Math.round((Math.min(attended, held) / held) * 100)
}

/** Sort by total (desc) then name, and assign competition ranks (1, 2, 2, 4). */
export function rankRows<T extends { total: number; full_name: string }>(rows: T[]): (T & { rank: number })[] {
  const sorted = [...rows].sort((a, b) => b.total - a.total || a.full_name.localeCompare(b.full_name))
  let rank = 0
  return sorted.map((row, i) => {
    if (i === 0 || row.total !== sorted[i - 1].total) rank = i + 1
    return { ...row, rank }
  })
}

/** Sum of the best `count` scores (the best 2 of 3 evaluations count). */
export function bestOf(scores: number[], count = 2): number {
  return [...scores].sort((a, b) => b - a).slice(0, count).reduce((s, x) => s + x, 0)
}

export function formatPoints(points: number): string {
  return points > 0 ? `+${points}` : String(points)
}

/** Parse a whole-number points input; returns null for empty/invalid/zero. */
export function parsePoints(input: string): number | null {
  const trimmed = input.trim().replace(/^\+/, '')
  if (!/^-?\d+$/.test(trimmed)) return null
  const n = Number(trimmed)
  return n === 0 ? null : n
}
