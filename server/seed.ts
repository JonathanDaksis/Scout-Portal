import { collections, newId, now } from './db.js'
import { hashPassword } from './auth.js'
import { semesterFor } from '../src/lib/semesters.js'

/** Inserts the starting sections, parameters, rating categories and first season (only if missing). */
export async function seedIfEmpty() {
  const c = await collections()

  if (!(await c.sections.countDocuments())) {
    await c.sections.insertMany([
      { _id: newId(), code: 'ashbal', name_en: 'Ashbal', name_ar: 'أشبال', sort: 1 },
      { _id: newId(), code: 'kashafeen', name_en: 'Kashafeen', name_ar: 'كشافين', sort: 2 },
    ])
  }
  // Point values are starting suggestions; change them later in Admin → Parameters.
  if (!(await c.parameters.countDocuments())) {
    await c.parameters.insertMany([
      { _id: newId(), code: 'attended', name_en: 'Attended', name_ar: 'حضور', points: 10, active: true, sort: 1 },
      { _id: newId(), code: 'on_time', name_en: 'On time', name_ar: 'في الموعد', points: 5, active: true, sort: 2 },
      { _id: newId(), code: 'uniform', name_en: 'Uniform', name_ar: 'الزي الكامل', points: 3, active: true, sort: 3 },
      { _id: newId(), code: 'kotayeb', name_en: 'Kotayeb', name_ar: 'كتيب', points: 5, active: true, sort: 4 },
    ])
  }
  if (!(await c.categories.countDocuments())) {
    await c.categories.insertMany([
      { _id: newId(), name_en: 'Teamwork', name_ar: 'العمل الجماعي', points_per_star: 2, active: true, sort: 1 },
      { _id: newId(), name_en: 'Discipline', name_ar: 'الانضباط', points_per_star: 2, active: true, sort: 2 },
      { _id: newId(), name_en: 'Kotayeb', name_ar: 'الكتيّب', points_per_star: 2, active: true, sort: 3 },
    ])
  }
  if (!(await c.seasons.countDocuments())) {
    await c.seasons.insertOne({ _id: newId(), name: semesterFor(new Date()), started_at: now(), ended_at: null, is_current: true })
  }
}

/** Creates the admin account, or resets its password and admin rights if the email already exists. */
export async function upsertAdmin(email: string, password: string, fullName: string) {
  const { users } = await collections()
  const normalized = email.trim().toLowerCase()
  const password_hash = await hashPassword(password)
  const existing = await users.findOne({ email: normalized })
  if (existing) {
    await users.updateOne({ _id: existing._id }, {
      $set: { password_hash, is_admin: true, active: true, ...(fullName ? { full_name: fullName } : {}) },
    })
    return 'updated' as const
  }
  await users.insertOne({
    _id: newId(), email: normalized, full_name: fullName || normalized.split('@')[0], password_hash,
    is_admin: true, active: true, language: 'en', created_at: now(),
  })
  return 'created' as const
}
