// Scout year = two semesters:
//   Spring: February → early May
//   Summer: mid June → early November
// Between semesters, the name points to the one that comes next.

export type SemesterName = `${'Spring' | 'Summer'} ${number}`

/** The semester that is running (or coming up next) on the given date, e.g. "Spring 2027". */
export function semesterFor(date: Date): SemesterName {
  const y = date.getFullYear()
  const m = date.getMonth() + 1 // 1–12
  const d = date.getDate()
  if (m < 5 || (m === 5 && d <= 10)) return `Spring ${y}`
  if (m < 11 || (m === 11 && d <= 10)) return `Summer ${y}`
  return `Spring ${y + 1}`
}

/** The semester after a name like "Spring 2027" → "Summer 2027"; null if the name isn't in that form. */
export function semesterAfter(name: string): SemesterName | null {
  const match = /^(spring|summer)\s+(\d{4})$/i.exec(name.trim())
  if (!match) return null
  const year = Number(match[2])
  return match[1].toLowerCase() === 'spring' ? `Summer ${year}` : `Spring ${year + 1}`
}

/** Suggested name for a new semester: the one for today, or the next one if today's already exists. */
export function suggestSemesterName(today: Date, currentName: string | undefined): string {
  const byDate = semesterFor(today)
  if (currentName && byDate.toLowerCase() === currentName.trim().toLowerCase()) return semesterAfter(currentName) ?? byDate
  return byDate
}
