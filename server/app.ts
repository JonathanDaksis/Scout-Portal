import { Hono, type Context } from 'hono'
import { MongoServerError } from 'mongodb'
import { collections, getDb, newId, now, out, type UserDoc } from './db.js'
import {
  checkPassword, endSession, hashPassword, publicUser, requireAdmin, requireUser, startSession, validPassword, type Env,
} from './auth.js'
import { HttpError, badRequest, bool, date, forbidden, int, notFound, optStr, str } from './errors.js'
import {
  attendance, canChange, currentSeasonId, insertEntries, leaderboard, prepareEntry, ratingAverages, removeEntries,
  updateEntry, withRefs,
} from './scores.js'
import { mailConfigured, sendMail } from './mail.js'
import { randomInt } from 'node:crypto'
import { CHILD_INFO_FIELDS, EVAL_MAX_DEFAULT, EVAL_ROUNDS } from '../src/lib/types.js'
import { gradeLevel } from '../src/lib/grades.js'

const app = new Hono<Env>().basePath('/api')

const body = async (c: Context): Promise<Record<string, unknown>> => {
  try {
    const b = await c.req.json()
    return b && typeof b === 'object' ? (b as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}
const me = (c: Context<Env>): UserDoc => c.get('user')
const ok = (c: Context) => c.json({ ok: true })

// ── errors ──────────────────────────────────────────────────────────
app.onError((err, c) => {
  if (err instanceof HttpError) return c.json({ error: err.message }, err.status)
  if (err instanceof MongoServerError && err.code === 11000) return c.json({ error: 'Already exists' }, 409)
  console.error(err)
  return c.json({ error: err instanceof Error ? err.message : 'Server error' }, 500)
})
app.notFound((c) => c.json({ error: 'Not found' }, 404))

// CSRF guard: every state-changing request must be JSON (a cross-site form can't send that).
app.use('*', async (c, next) => {
  if (c.req.method !== 'GET' && !(c.req.header('content-type') ?? '').includes('application/json')) {
    throw new HttpError(415, 'Expected JSON')
  }
  await next()
})

// Everything except login/logout requires a signed-in, active user.
app.use('*', async (c, next) => {
  if (c.req.path.startsWith('/api/auth/')) return next()
  return requireUser(c, next)
})

// ── auth & my account ───────────────────────────────────────────────
app.post('/auth/login', async (c) => {
  const b = await body(c)
  const { users } = await collections()
  const user = await users.findOne({ email: str(b.email, 'email').toLowerCase() })
  // A small private app: telling leaders the email isn't registered helps more than hiding it.
  if (!user) throw new HttpError(404, 'email_not_found')
  if (!(await checkPassword(String(b.password ?? ''), user.password_hash))) {
    throw new HttpError(401, 'invalid_credentials')
  }
  if (user.pending) throw new HttpError(403, 'account_pending')
  if (!user.active) throw new HttpError(403, 'account_disabled')
  await startSession(c, user._id)
  return c.json(publicUser(user))
})

function validEmail(v: unknown) {
  const email = str(v, 'email', { max: 200 }).toLowerCase()
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw badRequest('Invalid email')
  return email
}

const lang = (v: unknown) => (v === 'ar' ? 'ar' : 'en') as UserDoc['language']

/** Sign-up from the login page. The account stays locked until an admin approves it. */
app.post('/auth/register', async (c) => {
  const b = await body(c)
  const { users } = await collections()
  const email = validEmail(b.email)
  if (await users.findOne({ email })) throw new HttpError(409, 'email_taken')
  const doc: UserDoc = {
    _id: newId(), email, full_name: str(b.full_name, 'full_name'), password_hash: await hashPassword(validPassword(b.password)),
    is_admin: false, active: false, pending: true, language: lang(b.language), created_at: now(),
  }
  await users.insertOne(doc)
  // Let the admins know (best effort: a mail failure must not fail the sign-up).
  const admins = await users.find({ is_admin: true, active: true }).toArray()
  await Promise.all(admins.map((a) => sendMail({
    to: a.email,
    subject: `New sign-up waiting for approval: ${doc.full_name}`,
    text: `${doc.full_name} (${doc.email}) asked for a leader account.\n\nOpen Admin → Leaders in Scouts Portal to approve or reject it.`,
  }).catch((err) => console.error('[mail] sign-up notice failed', err))))
  return c.json({ ok: true }, 201)
})

const RESET_TTL_MS = 10 * 60 * 1000
const RESEND_AFTER_MS = 60 * 1000
const MAX_CODE_ATTEMPTS = 5

/** Emails a 6-digit code to the account's address. */
app.post('/auth/forgot', async (c) => {
  // Say so plainly instead of pretending a code was sent (checked before the lookup, so it reveals nothing about accounts).
  if (!mailConfigured() && process.env.NODE_ENV !== 'test') throw new HttpError(503, 'email_not_configured')
  const b = await body(c)
  const { users, resets } = await collections()
  const user = await users.findOne({ email: validEmail(b.email) })
  if (!user) throw new HttpError(404, 'email_not_found')
  if (user.pending) throw new HttpError(403, 'account_pending')
  if (!user.active) throw new HttpError(403, 'account_disabled')
  const existing = await resets.findOne({ _id: user._id })
  if (existing && Date.now() - Date.parse(existing.sent_at) < RESEND_AFTER_MS) return ok(c)

  const code = String(randomInt(0, 1_000_000)).padStart(6, '0')
  await resets.replaceOne({ _id: user._id }, {
    code_hash: await hashPassword(code), expires_at: new Date(Date.now() + RESET_TTL_MS), sent_at: now(), attempts: 0,
  }, { upsert: true })
  const ar = user.language === 'ar'
  await sendMail({
    to: user.email,
    subject: ar ? `رمز إعادة تعيين كلمة المرور: ${code}` : `Your password reset code: ${code}`,
    text: ar
      ? `رمز إعادة تعيين كلمة المرور الخاص بك هو: ${code}\n\nالرمز صالح لمدة ١٠ دقائق. إذا لم تطلب ذلك، تجاهل هذه الرسالة.`
      : `Your Scouts Portal password reset code is: ${code}\n\nIt expires in 10 minutes. If you didn't ask for this, ignore this email.`,
  })
  return ok(c)
})

/** Checks an emailed code (wrong guesses count toward the limit). Returns the user it belongs to. */
async function checkResetCode(b: Record<string, unknown>) {
  const { users, resets } = await collections()
  const user = await users.findOne({ email: validEmail(b.email) })
  const reset = user ? await resets.findOne({ _id: user._id }) : null
  if (!user || !reset || reset.expires_at.getTime() < Date.now()) throw badRequest('invalid_code')
  if (reset.attempts >= MAX_CODE_ATTEMPTS) {
    await resets.deleteOne({ _id: user._id })
    throw badRequest('too_many_attempts')
  }
  if (!(await checkPassword(String(b.code ?? '').trim(), reset.code_hash))) {
    await resets.updateOne({ _id: user._id }, { $inc: { attempts: 1 } })
    throw badRequest('invalid_code')
  }
  return user
}

/** Step 1: is the code right? Doesn't use the code up, so step 2 can send it again. */
app.post('/auth/verify-code', async (c) => {
  await checkResetCode(await body(c))
  return ok(c)
})

/** Step 2: checks the code again, sets the new password and signs the user in. */
app.post('/auth/reset', async (c) => {
  const b = await body(c)
  const password = validPassword(b.password)
  const user = await checkResetCode(b)
  const { users, resets } = await collections()
  await resets.deleteOne({ _id: user._id })
  await users.updateOne({ _id: user._id }, { $set: { password_hash: await hashPassword(password) } })
  if (!user.active || user.pending) throw new HttpError(403, 'account_disabled')
  await startSession(c, user._id)
  return c.json(publicUser(user))
})

app.post('/auth/logout', (c) => { endSession(c); return ok(c) })

app.get('/me', (c) => c.json(publicUser(me(c))))

app.patch('/me', async (c) => {
  const b = await body(c)
  const set: Partial<UserDoc> = {}
  if (b.full_name !== undefined) set.full_name = str(b.full_name, 'full_name')
  if (b.language !== undefined) {
    if (b.language !== 'en' && b.language !== 'ar') throw badRequest('language must be en or ar')
    set.language = b.language
  }
  const { users } = await collections()
  const user = await users.findOneAndUpdate({ _id: me(c)._id }, { $set: set }, { returnDocument: 'after' })
  return c.json(publicUser(user!))
})

app.post('/me/password', async (c) => {
  const b = await body(c)
  const { users } = await collections()
  await users.updateOne({ _id: me(c)._id }, { $set: { password_hash: await hashPassword(validPassword(b.password)) } })
  return ok(c)
})

// ── reference data (read: everyone) ─────────────────────────────────
app.get('/sections', async (c) => {
  const { sections } = await collections()
  return c.json((await sections.find().sort({ sort: 1 }).toArray()).map(out))
})

app.get('/patrols', async (c) => {
  const { patrols } = await collections()
  return c.json((await patrols.find().sort({ name: 1 }).toArray()).map(out))
})

app.get('/children', async (c) => {
  const { children } = await collections()
  return c.json((await children.find().sort({ full_name: 1 }).toArray()).map(out))
})

app.get('/seasons', async (c) => {
  const { seasons } = await collections()
  return c.json((await seasons.find().sort({ started_at: -1 }).toArray()).map(out))
})

app.get('/parameters', async (c) => {
  const { parameters } = await collections()
  return c.json((await parameters.find().sort({ sort: 1, name_en: 1 }).toArray()).map(out))
})

app.get('/categories', async (c) => {
  const { categories } = await collections()
  return c.json((await categories.find().sort({ sort: 1, name_en: 1 }).toArray()).map(out))
})

app.get('/profiles', async (c) => {
  const { users } = await collections()
  return c.json((await users.find().sort({ full_name: 1 }).toArray()).map(publicUser))
})

// ── children & patrols (admin) ──────────────────────────────────────
async function childFields(b: Record<string, unknown>, partial: boolean) {
  const c = await collections()
  const set: Record<string, unknown> = {}
  if (!partial || b.full_name !== undefined) set.full_name = str(b.full_name, 'full_name')
  if (!partial || b.section_id !== undefined) {
    const section = await c.sections.findOne({ _id: str(b.section_id, 'section_id') })
    if (!section) throw notFound('Section not found')
    set.section_id = section._id
  }
  if (!partial || b.patrol_id !== undefined) set.patrol_id = optStr(b.patrol_id, 'patrol_id')
  if (!partial || b.phone !== undefined) set.phone = optStr(b.phone, 'phone', 40)
  if (b.active !== undefined) set.active = bool(b.active, 'active')
  Object.assign(set, childInfoFields(b))
  return set
}

/** Optional personal info. Only fields present in the body are changed. */
function childInfoFields(b: Record<string, unknown>) {
  const set: Record<string, unknown> = {}
  for (const field of CHILD_INFO_FIELDS) {
    if (b[field] === undefined) continue
    if (field === 'gender') {
      if (b.gender !== null && b.gender !== '' && b.gender !== 'male' && b.gender !== 'female') throw badRequest('gender must be male or female')
      set.gender = b.gender || null
    } else if (field === 'birthdate') {
      set.birthdate = b.birthdate ? date(b.birthdate, 'birthdate') : null
    } else {
      set[field] = optStr(b[field], field, 300)
    }
  }
  if ('grade' in set) set.grade_level = gradeLevel(set.grade as string | null)
  return set
}

async function checkPatrol(patrolId: unknown, sectionId: unknown) {
  if (!patrolId) return
  const { patrols } = await collections()
  const patrol = await patrols.findOne({ _id: String(patrolId) })
  if (!patrol || patrol.section_id !== sectionId) throw badRequest('Patrol does not belong to this section')
}

app.post('/children', requireAdmin, async (c) => {
  const set = await childFields(await body(c), false)
  await checkPatrol(set.patrol_id, set.section_id)
  const { children } = await collections()
  const doc = { ...set, _id: newId(), full_name: set.full_name as string, section_id: set.section_id as string,
    patrol_id: set.patrol_id as string | null, phone: set.phone as string | null, active: true }
  await children.insertOne(doc)
  return c.json(out(doc), 201)
})

app.patch('/children/:id', requireAdmin, async (c) => {
  const { children } = await collections()
  const existing = await children.findOne({ _id: c.req.param('id') })
  if (!existing) throw notFound('Child not found')
  const set = await childFields(await body(c), true)
  await checkPatrol(set.patrol_id === undefined ? existing.patrol_id : set.patrol_id, set.section_id ?? existing.section_id)
  const updated = await children.findOneAndUpdate({ _id: existing._id }, { $set: set }, { returnDocument: 'after' })
  return c.json(out(updated!))
})

app.delete('/children/:id', requireAdmin, async (c) => {
  const { children, evaluations } = await collections()
  const id = c.req.param('id')
  const child = await children.findOne({ _id: id }, { projection: { active: 1 } })
  if (!child) throw notFound()
  if (child.active) throw badRequest('Deactivate this scout first, then delete')
  await removeEntries({ child_id: id }, me(c))
  await evaluations.deleteMany({ child_id: id })
  await children.deleteOne({ _id: id })
  return ok(c)
})

/** Bulk import: rows already have a resolved section_id; patrols are created by name if missing. */
app.post('/children/import', requireAdmin, async (c) => {
  const b = await body(c)
  if (!Array.isArray(b.rows) || !b.rows.length || b.rows.length > 2000) throw badRequest('rows must be a non-empty list')
  const { children, patrols, sections } = await collections()
  const sectionIds = new Set((await sections.find().toArray()).map((s) => s._id))
  const patrolKey = (sectionId: string, name: string) => `${sectionId}|${name.toLowerCase()}`
  const patrolIds = new Map((await patrols.find().toArray()).map((p) => [patrolKey(p.section_id, p.name), p._id]))

  const docs = []
  for (const raw of b.rows as Record<string, unknown>[]) {
    const section_id = str(raw.section_id, 'section_id')
    if (!sectionIds.has(section_id)) throw badRequest('Unknown section')
    const patrolName = optStr(raw.patrol, 'patrol', 100)
    let patrol_id: string | null = null
    if (patrolName) {
      const key = patrolKey(section_id, patrolName)
      if (!patrolIds.has(key)) {
        const id = newId()
        await patrols.insertOne({ _id: id, section_id, name: patrolName })
        patrolIds.set(key, id)
      }
      patrol_id = patrolIds.get(key)!
    }
    docs.push({ _id: newId(), full_name: str(raw.full_name, 'full_name'), section_id, patrol_id,
      phone: optStr(raw.phone, 'phone', 40), active: true })
  }
  await children.insertMany(docs)
  return c.json({ imported: docs.length })
})

app.post('/patrols', requireAdmin, async (c) => {
  const b = await body(c)
  const { patrols, sections } = await collections()
  const section = await sections.findOne({ _id: str(b.section_id, 'section_id') })
  if (!section) throw notFound('Section not found')
  const doc = { _id: newId(), section_id: section._id, name: str(b.name, 'name', { max: 100 }) }
  await patrols.insertOne(doc)
  return c.json(out(doc), 201)
})

app.patch('/patrols/:id', requireAdmin, async (c) => {
  const { patrols } = await collections()
  const updated = await patrols.findOneAndUpdate({ _id: c.req.param('id') },
    { $set: { name: str((await body(c)).name, 'name', { max: 100 }) } }, { returnDocument: 'after' })
  if (!updated) throw notFound()
  return c.json(out(updated))
})

app.delete('/patrols/:id', requireAdmin, async (c) => {
  const { patrols, children } = await collections()
  const id = c.req.param('id')
  await children.updateMany({ patrol_id: id }, { $set: { patrol_id: null } })
  await patrols.deleteOne({ _id: id })
  return ok(c)
})

// ── parameters & rating categories (admin) ──────────────────────────
function settingsFields(b: Record<string, unknown>, valueField: 'points' | 'points_per_star', partial: boolean) {
  const set: Record<string, unknown> = {}
  const nameEn = b.name_en !== undefined ? str(b.name_en, 'name_en', { required: false, max: 100 }) : undefined
  const nameAr = b.name_ar !== undefined ? str(b.name_ar, 'name_ar', { required: false, max: 100 }) : undefined
  if (!partial && !nameEn && !nameAr) throw badRequest('name is required')
  if (nameEn !== undefined || nameAr !== undefined) {
    if (!nameEn && !nameAr) throw badRequest('name is required')
    set.name_en = nameEn || nameAr
    set.name_ar = nameAr || nameEn
  }
  if (!partial || b[valueField] !== undefined) {
    set[valueField] = valueField === 'points_per_star'
      ? int(b[valueField], valueField, { min: 1, max: 1000 })
      : int(b[valueField], valueField, { min: -1000, max: 1000 })
  }
  if (!partial || b.sort !== undefined) set.sort = int(b.sort ?? 0, 'sort')
  if (!partial || b.active !== undefined) set.active = bool(b.active ?? true, 'active')
  return set
}

for (const [path, colName, valueField, refField] of [
  ['parameters', 'parameters', 'points', 'parameter_id'],
  ['categories', 'rating_categories', 'points_per_star', 'category_id'],
] as const) {
  const settings = async () => (await getDb()).collection<{ _id: string } & Record<string, unknown>>(colName)

  app.post(`/${path}`, requireAdmin, async (c) => {
    const col = await settings()
    const doc = { _id: newId(), ...(colName === 'parameters' ? { code: null } : {}), ...settingsFields(await body(c), valueField, false) }
    await col.insertOne(doc)
    return c.json(out(doc), 201)
  })

  app.patch(`/${path}/:id`, requireAdmin, async (c) => {
    const col = await settings()
    const updated = await col.findOneAndUpdate({ _id: c.req.param('id') },
      { $set: settingsFields(await body(c), valueField, true) }, { returnDocument: 'after' })
    if (!updated) throw notFound()
    return c.json(out(updated))
  })

  // Used in scores already → deactivate instead, so history keeps its names.
  app.delete(`/${path}/:id`, requireAdmin, async (c) => {
    const { entries } = await collections()
    const col = await settings()
    const id = c.req.param('id')
    if (await entries.findOne({ [refField]: id }, { projection: { _id: 1 } })) {
      await col.updateOne({ _id: id }, { $set: { active: false } })
      return c.json({ deactivated: true })
    }
    await col.deleteOne({ _id: id })
    return c.json({ deleted: true })
  })
}

// ── leaders (admin) ─────────────────────────────────────────────────
app.post('/profiles', requireAdmin, async (c) => {
  const b = await body(c)
  const { users } = await collections()
  const email = validEmail(b.email)
  if (await users.findOne({ email })) throw new HttpError(409, 'A leader with this email already exists')
  const doc: UserDoc = {
    _id: newId(), email, full_name: str(b.full_name, 'full_name'), password_hash: await hashPassword(validPassword(b.password)),
    is_admin: false, active: true, language: 'en', created_at: now(), section_id: await optSection(b.section_id),
  }
  await users.insertOne(doc)
  return c.json(publicUser(doc), 201)
})

/** A section id (or null = no default group), checked against the real sections. */
async function optSection(v: unknown): Promise<string | null> {
  if (v === undefined || v === null || v === '') return null
  const { sections } = await collections()
  const section = await sections.findOne({ _id: str(v, 'section_id') })
  if (!section) throw notFound('Section not found')
  return section._id
}

app.patch('/profiles/:id', requireAdmin, async (c) => {
  const id = c.req.param('id')
  const b = await body(c)
  if (id === me(c)._id && (b.is_admin !== undefined || b.active !== undefined)) throw badRequest("You can't change your own role or status")
  const set: Partial<UserDoc> = {}
  if (b.section_id !== undefined) set.section_id = await optSection(b.section_id)
  if (b.nickname !== undefined) set.nickname = optStr(b.nickname, 'nickname', 40)
  if (b.is_admin !== undefined) set.is_admin = bool(b.is_admin, 'is_admin')
  if (b.active !== undefined) set.active = bool(b.active, 'active')
  if (b.full_name !== undefined) set.full_name = str(b.full_name, 'full_name')
  const { users } = await collections()
  const updated = await users.findOneAndUpdate({ _id: id }, { $set: set }, { returnDocument: 'after' })
  if (!updated) throw notFound()
  return c.json(publicUser(updated))
})

/** Approve a sign-up: the account becomes an active leader. */
app.post('/profiles/:id/approve', requireAdmin, async (c) => {
  const { users } = await collections()
  const user = await users.findOneAndUpdate({ _id: c.req.param('id'), pending: true },
    { $set: { active: true, pending: false } }, { returnDocument: 'after' })
  if (!user) throw notFound()
  const ar = user.language === 'ar'
  await sendMail({
    to: user.email,
    subject: ar ? 'تمت الموافقة على حسابك' : 'Your Scouts Portal account is approved',
    text: ar ? 'تمت الموافقة على حسابك. يمكنك الآن تسجيل الدخول.' : 'Your account has been approved. You can sign in now.',
  }).catch((err) => console.error('[mail] approval notice failed', err))
  return c.json(publicUser(user))
})

/** Reject a sign-up: only pending accounts can be deleted. */
app.delete('/profiles/:id', requireAdmin, async (c) => {
  const { users } = await collections()
  const id = c.req.param('id')
  if (id === me(c)._id) throw badRequest("You can't delete your own account")
  // Only sign-up requests and deactivated leaders can be deleted.
  const res = await users.deleteOne({ _id: id, $or: [{ pending: true }, { active: false }] })
  if (!res.deletedCount) throw badRequest('Deactivate this leader first, then delete')
  return ok(c)
})

app.post('/profiles/:id/password', requireAdmin, async (c) => {
  const { users } = await collections()
  const res = await users.updateOne({ _id: c.req.param('id') },
    { $set: { password_hash: await hashPassword(validPassword((await body(c)).password)) } })
  if (!res.matchedCount) throw notFound()
  return ok(c)
})

// ── seasons (admin) ─────────────────────────────────────────────────
app.patch('/seasons/:id', requireAdmin, async (c) => {
  const { seasons } = await collections()
  const b = await body(c)
  const set: { name?: string; eval_max?: number } = {}
  if (b.name !== undefined) set.name = str(b.name, 'name', { max: 100 })
  if (b.eval_max !== undefined) set.eval_max = int(b.eval_max, 'eval_max', { min: 1, max: 1000 })
  if (!Object.keys(set).length) throw badRequest('Nothing to change')
  const updated = await seasons.findOneAndUpdate({ _id: c.req.param('id') }, { $set: set }, { returnDocument: 'after' })
  if (!updated) throw notFound()
  return c.json(out(updated))
})

/** Archive the current season and start a fresh one where everyone has 0 points. */
app.post('/seasons/start', requireAdmin, async (c) => {
  const name = str((await body(c)).name, 'name', { max: 100 })
  const { seasons } = await collections()
  const ts = now()
  await seasons.updateMany({ is_current: true }, { $set: { is_current: false, ended_at: ts } })
  const doc = { _id: newId(), name, started_at: ts, ended_at: null, is_current: true }
  await seasons.insertOne(doc)
  return c.json(out(doc), 201)
})

// ── meetings ────────────────────────────────────────────────────────
app.get('/meetings', async (c) => {
  const { meetings } = await collections()
  const season = str(c.req.query('season'), 'season')
  return c.json((await meetings.find({ season_id: season }).sort({ date: -1, created_at: -1 }).toArray()).map(out))
})

app.post('/meetings', async (c) => {
  const b = await body(c)
  const { meetings, sections } = await collections()
  const section = await sections.findOne({ _id: str(b.section_id, 'section_id') })
  if (!section) throw notFound('Section not found')
  const doc = {
    _id: newId(), section_id: section._id, season_id: await currentSeasonId(), date: date(b.date, 'date'),
    title: optStr(b.title, 'title', 150), created_by: me(c)._id, created_at: now(),
  }
  await meetings.insertOne(doc)
  return c.json(out(doc), 201)
})

app.get('/meetings/:id', async (c) => {
  const { meetings, meetingParameters } = await collections()
  const meeting = await meetings.findOne({ _id: c.req.param('id') })
  const weekly = meeting ? await meetingParameters.find({ meeting_id: meeting._id }).sort({ created_at: 1 }).toArray() : []
  return c.json({ meeting: meeting ? out(meeting) : null, weekly: weekly.map(out) })
})

app.delete('/meetings/:id', requireAdmin, async (c) => {
  const { meetings, meetingParameters } = await collections()
  const meeting = await meetings.findOne({ _id: c.req.param('id') })
  if (!meeting) throw notFound()
  await removeEntries({ meeting_id: meeting._id }, me(c))
  await meetingParameters.deleteMany({ meeting_id: meeting._id })
  await meetings.deleteOne({ _id: meeting._id })
  return ok(c)
})

app.post('/meetings/:id/weekly', async (c) => {
  const b = await body(c)
  const { meetings, meetingParameters } = await collections()
  const meeting = await meetings.findOne({ _id: c.req.param('id') })
  if (!meeting) throw notFound('Meeting not found')
  const points = int(b.points, 'points', { min: -1000, max: 1000 })
  if (points === 0) throw badRequest('points must not be 0')
  const doc = { _id: newId(), meeting_id: meeting._id, name: str(b.name, 'name', { max: 100 }), points, created_by: me(c)._id, created_at: now() }
  await meetingParameters.insertOne(doc)
  return c.json(out(doc), 201)
})

app.delete('/weekly/:id', async (c) => {
  const { meetingParameters } = await collections()
  const mp = await meetingParameters.findOne({ _id: c.req.param('id') })
  if (!mp) throw notFound()
  if (!canChange(me(c), mp.created_by)) throw forbidden('Only the leader who added this (or the admin) can delete it')
  await removeEntries({ meeting_parameter_id: mp._id }, me(c))
  await meetingParameters.deleteOne({ _id: mp._id })
  return ok(c)
})

// ── score entries ───────────────────────────────────────────────────
app.get('/entries', async (c) => {
  const { entries } = await collections()
  const meeting = c.req.query('meeting')
  const child = c.req.query('child')
  const season = c.req.query('season')
  if (meeting) return c.json((await entries.find({ meeting_id: meeting }).toArray()).map(out))
  if (child && season) {
    return c.json(await withRefs(await entries.find({ child_id: child, season_id: season }).sort({ created_at: -1 }).toArray()))
  }
  if (season) return c.json(await withRefs(await entries.find({ season_id: season }).sort({ created_at: 1 }).toArray()))
  throw badRequest('Pass meeting, or season (and optionally child)')
})

app.post('/entries', async (c) => {
  const b = await c.req.json().catch(() => null)
  const list = Array.isArray(b) ? b : b && typeof b === 'object' ? [b] : null
  if (!list?.length || list.length > 500) throw badRequest('Send one entry or a list of entries')
  const seasonCache: { id?: string } = {}
  const docs = []
  for (const item of list) docs.push(await prepareEntry(item as Record<string, unknown>, me(c), seasonCache))
  const created = await insertEntries(docs, me(c))
  return c.json(Array.isArray(b) ? created : created[0], 201)
})

app.patch('/entries/:id', async (c) => c.json(await updateEntry(c.req.param('id'), await body(c), me(c))))

app.delete('/entries/:id', async (c) => {
  const { entries } = await collections()
  const entry = await entries.findOne({ _id: c.req.param('id') })
  if (!entry) throw notFound('Entry not found')
  if (!canChange(me(c), entry.created_by)) throw forbidden('Only the leader who entered this (or the admin) can change it')
  await removeEntries({ _id: entry._id }, me(c))
  return ok(c)
})

// ── reports ─────────────────────────────────────────────────────────
// ── evaluations (3 per semester, best 2 count) ─────────────────────
app.get('/evaluations', async (c) => {
  const { evaluations } = await collections()
  return c.json((await evaluations.find({ season_id: str(c.req.query('season'), 'season') }).toArray()).map(out))
})

/** Set (or clear, with score null) one scout's score for one evaluation round. */
app.put('/evaluations', async (c) => {
  const b = await body(c)
  const col = await collections()
  const season = await col.seasons.findOne({ _id: str(b.season_id, 'season_id') })
  if (!season) throw notFound('Season not found')
  const childId = str(b.child_id, 'child_id')
  if (!(await col.children.findOne({ _id: childId }, { projection: { _id: 1 } }))) throw notFound('Child not found')
  const round = int(b.round, 'round', { min: 1, max: EVAL_ROUNDS })
  const key = { season_id: season._id, child_id: childId, round }
  if (b.score === null || b.score === '') {
    await col.evaluations.deleteOne(key)
    return ok(c)
  }
  const max = season.eval_max ?? EVAL_MAX_DEFAULT
  const score = int(b.score, 'score')
  if (score < 0 || score > max) throw badRequest(`score must be between 0 and ${max}`)
  const updated = await col.evaluations.findOneAndUpdate(key,
    { $set: { score, created_by: me(c)._id, updated_at: now() }, $setOnInsert: { _id: newId() } },
    { upsert: true, returnDocument: 'after' })
  return c.json(out(updated!))
})

app.get('/leaderboard', async (c) => c.json(await leaderboard(str(c.req.query('season'), 'season'))))

app.get('/rating-avgs', async (c) => c.json(await ratingAverages(str(c.req.query('season'), 'season'))))

app.get('/attendance', async (c) => {
  const q = (k: string) => c.req.query(k) || null
  const from = q('from'), to = q('to')
  return c.json(await attendance(str(q('season'), 'season'), q('section'), from && date(from, 'from'), to && date(to, 'to')))
})

app.get('/audit', requireAdmin, async (c) => {
  const { audit } = await collections()
  return c.json((await audit.find().sort({ at: -1 }).limit(200).toArray()).map(out))
})

export default app
