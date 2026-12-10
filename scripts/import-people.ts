// Imports scouts from the "People" Excel export.
//   npm run import-people -- "C:\path\to\PeopleNew.xlsx" --dry-run   (preview only)
//   npm run import-people -- "C:\path\to\PeopleNew.xlsx"             (write to the database)
//
// Section rule (no section column in the export): grade 7 or above → Kashafeen, below → Ashbal;
// if the grade is missing/unreadable, age 12+ → Kashafeen.
// Names are converted to English with scripts/people-import.config.json (which also lists people to skip).
// Re-running is safe: a person with the same Arabic name + birthdate is updated, not duplicated.
// On update, section / patrol / active are left alone (the admin may have changed them in the app).
import { existsSync, readFileSync } from 'node:fs'
import * as XLSX from 'xlsx'
import { closeDb, collections, newId } from '../server/db.js'
import { ageFrom, gradeLevel, sectionCodeFor } from '../src/lib/grades.js'
import type { Child } from '../src/lib/types.js'

try { process.loadEnvFile('.env') } catch { /* env may come from the shell instead */ }

const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const file = args.find((a) => !a.startsWith('--'))
if (!file) {
  console.error('Usage: npm run import-people -- "path/to/file.xlsx" [--dry-run]')
  process.exit(1)
}

// ── read the sheet ───────────────────────────────────────────────────
const wb = XLSX.read(readFileSync(file), { cellDates: true })
const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[wb.SheetNames[0]], { defval: null })

/** Case/space-insensitive column lookup. */
const col = (row: Record<string, unknown>, ...names: string[]) => {
  for (const key of Object.keys(row)) {
    const k = key.trim().toLowerCase()
    if (names.some((n) => n.toLowerCase() === k)) {
      const v = row[key]
      if (v === null || v === undefined) return null
      if (v instanceof Date) return v
      const s = String(v).trim()
      return s || null
    }
  }
  return null
}
const text = (row: Record<string, unknown>, ...names: string[]) => {
  const v = col(row, ...names)
  return v instanceof Date ? null : v
}

/** Excel dates arrive as local midnight; add 12h before taking the date so time zones can't shift the day. */
function toIsoDate(v: unknown): string | null {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return new Date(v.getTime() + 12 * 3600e3).toISOString().slice(0, 10)
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10)
  return null
}

const normalizeName = (s: string) => s.replace(/\s+/g, ' ').trim()
const matchKey = (name: string, birthdate: string | null | undefined) => `${normalizeName(name).toLowerCase()}|${birthdate ?? ''}`

// ── English names ────────────────────────────────────────────────────
// The real config holds people's names, so it's git-ignored; the example is used until you create it.
const configUrl = new URL('./people-import.config.json', import.meta.url)
const config = JSON.parse(readFileSync(existsSync(configUrl) ? configUrl : new URL('./people-import.config.example.json', import.meta.url), 'utf8')) as {
  exclude: string[]; phrases: Record<string, string>; words: Record<string, string>
}
const excluded = new Set(config.exclude.map(normalizeName))
const untranslated = new Set<string>()

/** Translate an Arabic name (or name part) word by word; unknown words are kept and reported. */
function toEnglish(arabic: string | null): string | null {
  if (!arabic) return null
  let s = normalizeName(arabic)
  for (const [phrase, en] of Object.entries(config.phrases)) s = s.split(phrase).join(`\u0000${en}\u0000`)
  return s.split('\u0000').flatMap((chunk, i) => {
    if (i % 2 === 1) return [chunk] // already-translated phrase
    return chunk.split(' ').filter(Boolean).map((w) => {
      if (!/[؀-ۿ]/.test(w)) return w
      const en = config.words[w]
      if (!en) untranslated.add(w)
      return en ?? w
    })
  }).join(' ')
}

interface Parsed {
  line: number
  sectionCode: 'ashbal' | 'kashafeen' | null
  reason: string
  info: Omit<Child, 'id' | 'section_id' | 'patrol_id' | 'active'>
}

const parsed: Parsed[] = []
const problems: string[] = []
rows.forEach((row, i) => {
  const line = i + 2 // header is line 1
  const parts = ['First Name', 'Second Name', 'Third Name', 'Fourth Name'].map((n) => text(row, n)).filter(Boolean)
  const full_name_ar = normalizeName(parts.join(' ') || text(row, 'Name', 'Full Name') || '')
  if (!full_name_ar) { problems.push(`Line ${line}: no name — skipped`); return }
  if (excluded.has(full_name_ar)) { problems.push(`Line ${line}: ${full_name_ar} — on the exclude list, skipped`); return }
  const full_name = toEnglish(full_name_ar)!

  const birthdate = toIsoDate(col(row, 'Birthdate', 'Birth Date', 'Date of Birth'))
  const grade = text(row, 'Grade')
  const level = gradeLevel(grade) ?? gradeLevel(text(row, 'Education Level'))
  const age = ageFrom(birthdate) ?? (Number(text(row, 'Age')) || null)
  const sectionCode = sectionCodeFor(level, age)
  const reason = level !== null ? `grade ${grade ?? text(row, 'Education Level')}` : age !== null ? `age ${age} (no readable grade)` : 'no grade or age'
  const genderRaw = (text(row, 'Gender') ?? '').toLowerCase()

  parsed.push({
    line, sectionCode, reason,
    info: {
      full_name,
      full_name_ar,
      phone: text(row, 'Mobile Phone', 'Phone', 'Mobile'),
      gender: genderRaw.startsWith('f') || genderRaw.includes('أنث') ? 'female' : genderRaw.startsWith('m') || genderRaw.includes('ذكر') ? 'male' : null,
      birthdate,
      email: text(row, 'Email'),
      grade,
      grade_level: level,
      school: text(row, 'School'),
      education_level: text(row, 'Education Level'),
      education_type: text(row, 'School Education type', 'Education type'),
      school_weekend: text(row, 'School Weekend'),
      address: text(row, 'Address Line', 'Address'),
      confession_father: toEnglish(text(row, 'اسم اب الاعتراف', 'Confession Father')),
    },
  })
  if (!sectionCode) problems.push(`Line ${line}: ${full_name} — no grade or age, can't choose a section; skipped`)
})

// ── compare with the database ────────────────────────────────────────
const c = await collections()
const sections = await c.sections.find().toArray()
const sectionId = new Map(sections.map((s) => [s.code, s._id]))
const sectionName = new Map(sections.map((s) => [s._id, s.name_en]))
const existing = await c.children.find().toArray()
const byKey = new Map(existing.map((ch) => [matchKey(ch.full_name_ar ?? ch.full_name, ch.birthdate), ch]))

const seen = new Set<string>()
const toInsert: Child[] = []
const toUpdate: { id: string; name: string; info: Parsed['info'] }[] = []
for (const p of parsed) {
  if (!p.sectionCode) continue
  const key = matchKey(p.info.full_name_ar ?? p.info.full_name, p.info.birthdate)
  if (seen.has(key)) { problems.push(`Line ${p.line}: ${p.info.full_name} appears twice in the file — second copy skipped`); continue }
  seen.add(key)
  const match = byKey.get(key)
  if (match) toUpdate.push({ id: match._id, name: p.info.full_name, info: p.info })
  else toInsert.push({ ...p.info, id: newId(), section_id: sectionId.get(p.sectionCode)!, patrol_id: null, active: true })
}

// ── report ───────────────────────────────────────────────────────────
const count = (code: string) => toInsert.filter((ch) => ch.section_id === sectionId.get(code)).length
console.log(`Read ${rows.length} rows from "${wb.SheetNames[0]}".`)
console.log(`New scouts: ${toInsert.length} (Ashbal ${count('ashbal')}, Kashafeen ${count('kashafeen')})`)
console.log(`Already in the app (info will be updated): ${toUpdate.length}`)

const unusual = parsed.filter((p) => p.info.grade_level == null || p.info.grade_level >= 13 || (ageFrom(p.info.birthdate) ?? 99) < 5)
if (unusual.length) {
  console.log('\nWorth a look (college students, very young, or grade unreadable):')
  for (const p of unusual) {
    console.log(`  line ${p.line}: ${p.info.full_name} — ${p.info.grade ?? 'no grade'}, age ${ageFrom(p.info.birthdate) ?? '?'} → ${p.sectionCode ?? 'skipped'} (${p.reason})`)
  }
}
if (problems.length) console.log('\nSkipped / problems:\n  ' + problems.join('\n  '))
if (untranslated.size) console.log('\nNo English spelling yet (kept in Arabic, add to people-import.config.json):', [...untranslated].join(', '))

if (dryRun) {
  console.log('\nDry run — nothing was written. Sections that would be assigned:')
  for (const ch of toInsert) console.log(`  ${sectionName.get(ch.section_id)?.padEnd(10)} ${ch.grade?.padEnd(20) ?? ''.padEnd(20)} ${ch.full_name}`)
} else {
  if (toInsert.length) await c.children.insertMany(toInsert.map(({ id, ...rest }) => ({ _id: id, ...rest })))
  for (const u of toUpdate) await c.children.updateOne({ _id: u.id }, { $set: u.info })
  console.log(`\n✔ Saved: ${toInsert.length} added, ${toUpdate.length} updated.`)
}
await closeDb()
