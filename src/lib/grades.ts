// Grade parsing and the section rule: grade 7 or above → Kashafeen, below → Ashbal.
import type { Lang } from './types'

export const KASHAFEEN_MIN_GRADE = 7
/** Used only when the grade is missing or unreadable. */
export const KASHAFEEN_MIN_AGE = 12

const ORDINALS: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6 }

/**
 * Turns a grade label into a sortable number:
 * 0 = kindergarten, 1–12 = school grades, 13+ = college year (13 = first year).
 * Returns null if the label can't be understood.
 */
export function gradeLevel(label: string | null | undefined): number | null {
  const s = (label ?? '').trim().toLowerCase()
  if (!s) return null
  if (/kindergarten|^kg|\bkg\d?\b|حضانة|روضة|كي جي/.test(s)) return 0
  if (/college|university|faculty|جامع|كلية/.test(s)) {
    const word = Object.keys(ORDINALS).find((w) => s.includes(w))
    const digit = s.match(/\d+/)
    return 12 + (word ? ORDINALS[word] : digit ? Number(digit[0]) : 1)
  }
  const m = s.match(/\d+/) // "8th", "Grade 7", "10"
  if (m) {
    const n = Number(m[0])
    if (n >= 1 && n <= 12) return n
  }
  return null
}

/** Age in whole years on `today` from a YYYY-MM-DD birthdate. */
export function ageFrom(birthdate: string | null | undefined, today = new Date()): number | null {
  if (!birthdate || !/^\d{4}-\d{2}-\d{2}$/.test(birthdate)) return null
  const [y, m, d] = birthdate.split('-').map(Number)
  let age = today.getFullYear() - y
  if (today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d)) age--
  return age >= 0 && age < 120 ? age : null
}

/** Section code for a child: by grade when known, otherwise by age. */
export function sectionCodeFor(level: number | null, age: number | null): 'ashbal' | 'kashafeen' | null {
  if (level !== null) return level >= KASHAFEEN_MIN_GRADE ? 'kashafeen' : 'ashbal'
  if (age !== null) return age >= KASHAFEEN_MIN_AGE ? 'kashafeen' : 'ashbal'
  return null
}

/** Short display name for a grade level, used in filters. */
export function gradeLabel(level: number, lang: Lang): string {
  if (level === 0) return lang === 'ar' ? 'روضة' : 'KG'
  if (level <= 12) return lang === 'ar' ? `الصف ${level}` : `Grade ${level}`
  return lang === 'ar' ? `جامعة – سنة ${level - 12}` : `College year ${level - 12}`
}
