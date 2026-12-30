// End-to-end API tests against a real (in-memory) MongoDB.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { MongoMemoryServer } from 'mongodb-memory-server'
import app from './app'
import { closeDb, collections } from './db'
import { seedIfEmpty, upsertAdmin } from './seed'
import { outbox } from './mail'
import { SignJWT } from 'jose'

let mongod: MongoMemoryServer

/** A tiny client that keeps the session cookie, like a browser would. */
function client() {
  let cookie = ''
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await app.request(`/api${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const setCookie = res.headers.get('set-cookie')
    if (setCookie) cookie = setCookie.split(';')[0]
    return { status: res.status, data: await res.json().catch(() => null) }
  }
  return {
    get: (p: string) => call('GET', p),
    post: (p: string, b: unknown = {}) => call('POST', p, b),
    patch: (p: string, b: unknown) => call('PATCH', p, b),
    put: (p: string, b: unknown) => call('PUT', p, b),
    del: (p: string) => call('DELETE', p, {}),
  }
}

const admin = client()
const leader = client()
const ids: Record<string, string> = {}

beforeAll(async () => {
  mongod = await MongoMemoryServer.create()
  process.env.MONGODB_URI = mongod.getUri()
  process.env.MONGODB_DB = 'test'
  process.env.SESSION_SECRET = 'test-secret-that-is-at-least-32-characters-long'
  await seedIfEmpty()
  await upsertAdmin('Admin@Example.com', 'admin-password', 'Admin A')
})

afterAll(async () => {
  await closeDb()
  await mongod?.stop()
})

describe('auth', () => {
  it('rejects requests without a session', async () => {
    expect((await client().get('/children')).status).toBe(401)
  })
  it('rejects a wrong password', async () => {
    expect((await client().post('/auth/login', { email: 'admin@example.com', password: 'nope' })).status).toBe(401)
  })
  it('logs the admin in (email is case-insensitive) without leaking the hash', async () => {
    const r = await admin.post('/auth/login', { email: 'ADMIN@example.com', password: 'admin-password' })
    expect(r.status).toBe(200)
    expect(r.data.is_admin).toBe(true)
    expect(r.data.password_hash).toBeUndefined()
  })
  it('blocks non-JSON writes (CSRF guard)', async () => {
    const res = await app.request('/api/auth/logout', { method: 'POST', headers: { 'Content-Type': 'text/plain' } })
    expect(res.status).toBe(415)
  })
})

describe('admin setup', () => {
  it('creates a leader who can sign in', async () => {
    const r = await admin.post('/profiles', { full_name: 'Leader B', email: 'leader@example.com', password: 'leader-pass' })
    expect(r.status).toBe(201)
    ids.leader = r.data.id
    expect((await admin.post('/profiles', { full_name: 'Dup', email: 'leader@example.com', password: 'leader-pass' })).status).toBe(409)
    expect((await leader.post('/auth/login', { email: 'leader@example.com', password: 'leader-pass' })).status).toBe(200)
  })

  it('has the seeded sections, parameters, categories and season', async () => {
    const sections = (await admin.get('/sections')).data
    expect(sections.map((s: { code: string }) => s.code)).toEqual(['ashbal', 'kashafeen'])
    ids.ashbal = sections[0].id
    const params = (await admin.get('/parameters')).data
    for (const p of params) ids[p.code] = p.id
    const cats = (await admin.get('/categories')).data
    ids.discipline = cats.find((c: { name_en: string }) => c.name_en === 'Discipline').id
    const seasons = (await admin.get('/seasons')).data
    expect(seasons).toHaveLength(1)
    ids.season1 = seasons[0].id
  })

  it('imports children and creates patrols on the fly', async () => {
    const r = await admin.post('/children/import', { rows: [
      { full_name: 'Ali', section_id: ids.ashbal, patrol: 'Lions', phone: '70123456' },
      { full_name: 'Sara', section_id: ids.ashbal, patrol: 'lions', phone: '' },
    ] })
    expect(r.data.imported).toBe(2)
    const patrols = (await admin.get('/patrols')).data
    expect(patrols).toHaveLength(1)   // "Lions" and "lions" are the same patrol
    const children = (await admin.get('/children')).data
    ids.ali = children.find((c: { full_name: string }) => c.full_name === 'Ali').id
    expect(children.every((c: { patrol_id: string }) => c.patrol_id === patrols[0].id)).toBe(true)
  })
})

describe('leader permissions', () => {
  it('cannot manage children, settings, leaders or seasons', async () => {
    expect((await leader.post('/children', { full_name: 'X', section_id: ids.ashbal })).status).toBe(403)
    expect((await leader.patch(`/parameters/${ids.attended}`, { points: 99 })).status).toBe(403)
    expect((await leader.patch(`/profiles/${ids.leader}`, { is_admin: true })).status).toBe(403)
    expect((await leader.post('/seasons/start', { name: 'Hack' })).status).toBe(403)
    expect((await leader.get('/audit')).status).toBe(403)
  })
})

describe('scoring', () => {
  it('admin creates a meeting in the current season and ticks attendance', async () => {
    const today = new Date().toISOString().slice(0, 10)
    const m = await admin.post('/meetings', { section_id: ids.ashbal, date: today })
    expect(m.status).toBe(201)
    expect(m.data.season_id).toBe(ids.season1)
    ids.meeting = m.data.id

    const tick = await admin.post('/entries', { child_id: ids.ali, meeting_id: ids.meeting, kind: 'parameter', parameter_id: ids.attended, points: 999 })
    expect(tick.status).toBe(201)
    expect(tick.data.points).toBe(10)   // client-sent points ignored
    ids.adminTick = tick.data.id

    const dup = await admin.post('/entries', { child_id: ids.ali, meeting_id: ids.meeting, kind: 'parameter', parameter_id: ids.attended })
    expect(dup.status).toBe(409)
  })

  it('leader ticks, adds a weekly parameter, rates and gives manual points', async () => {
    expect((await leader.post('/entries', { child_id: ids.ali, meeting_id: ids.meeting, kind: 'parameter', parameter_id: ids.uniform })).data.points).toBe(3)

    const wp = await leader.post(`/meetings/${ids.meeting}/weekly`, { name: 'Sportsmanship', points: 4 })
    ids.weekly = wp.data.id
    expect((await leader.post('/entries', [{ child_id: ids.ali, meeting_id: ids.meeting, kind: 'meeting_parameter', meeting_parameter_id: ids.weekly }])).data[0].points).toBe(4)

    const rating = await leader.post('/entries', { child_id: ids.ali, kind: 'rating', category_id: ids.discipline, stars: 4 })
    expect(rating.data.points).toBe(8)
    expect(rating.data.season_id).toBe(ids.season1)
    ids.rating = rating.data.id

    const manual = await leader.post('/entries', { child_id: ids.ali, kind: 'manual', points: -5, reason: 'Late' })
    expect(manual.data.points).toBe(-5)
    ids.manual = manual.data.id

    expect((await leader.post('/entries', { child_id: ids.ali, kind: 'manual', points: 5, reason: '' })).status).toBe(400)
    expect((await leader.post('/entries', { child_id: ids.ali, kind: 'rating', category_id: ids.discipline, stars: 6 })).status).toBe(400)
  })

  it('only the author or admin can change an entry', async () => {
    expect((await leader.del(`/entries/${ids.adminTick}`)).status).toBe(403)
    const edited = await leader.patch(`/entries/${ids.rating}`, { stars: 5, points: 1000 })
    expect(edited.data.points).toBe(10)   // recomputed from stars, not client points
    expect((await leader.patch(`/entries/${ids.manual}`, { points: -6 })).data.points).toBe(-6)
  })

  it('computes leaderboard, rating averages and attendance', async () => {
    const board = (await leader.get(`/leaderboard?season=${ids.season1}`)).data
    expect(board.find((r: { child_id: string }) => r.child_id === ids.ali).total).toBe(10 + 3 + 4 + 10 - 6)
    const avgs = (await leader.get(`/rating-avgs?season=${ids.season1}`)).data
    expect(avgs[0].avg_stars).toBe(5)
    const att = (await leader.get(`/attendance?season=${ids.season1}&section=${ids.ashbal}`)).data
    expect(att.find((a: { child_id: string }) => a.child_id === ids.ali)).toMatchObject({ held: 1, attended: 1 })
  })

  it('child history includes names of what was scored', async () => {
    const history = (await leader.get(`/entries?child=${ids.ali}&season=${ids.season1}`)).data
    expect(history.find((e: { kind: string }) => e.kind === 'meeting_parameter').meeting_parameter.name).toBe('Sportsmanship')
    expect(history.find((e: { kind: string }) => e.kind === 'rating').category.name_en).toBe('Discipline')
  })

  it('deleting a weekly parameter removes its ticks; audit log records it', async () => {
    expect((await leader.del(`/weekly/${ids.weekly}`)).status).toBe(200)
    const board = (await admin.get(`/leaderboard?season=${ids.season1}`)).data
    expect(board.find((r: { child_id: string }) => r.child_id === ids.ali).total).toBe(17)
    const audit = (await admin.get('/audit')).data
    expect(audit.some((a: { action: string }) => a.action === 'DELETE')).toBe(true)
    expect(audit.some((a: { action: string }) => a.action === 'UPDATE')).toBe(true)
  })

  it('a used parameter is deactivated instead of deleted', async () => {
    expect((await admin.del(`/parameters/${ids.attended}`)).data).toEqual({ deactivated: true })
    await admin.patch(`/parameters/${ids.attended}`, { active: true })
  })
})

describe('seasons', () => {
  it('starting a new season resets totals but keeps the old season', async () => {
    const s2 = await admin.post('/seasons/start', { name: 'Season 2' })
    expect(s2.status).toBe(201)
    const seasons = (await admin.get('/seasons')).data
    expect(seasons.filter((s: { is_current: boolean }) => s.is_current)).toHaveLength(1)
    const newBoard = (await admin.get(`/leaderboard?season=${s2.data.id}`)).data
    const oldBoard = (await admin.get(`/leaderboard?season=${ids.season1}`)).data
    expect(newBoard.find((r: { child_id: string }) => r.child_id === ids.ali).total).toBe(0)
    expect(oldBoard.find((r: { child_id: string }) => r.child_id === ids.ali).total).toBe(17)
    const m = await leader.post('/meetings', { section_id: ids.ashbal, date: '2027-01-10' })
    expect(m.data.season_id).toBe(s2.data.id)
  })
})

describe('leader nickname', () => {
  it('the admin sets and clears a nickname; leaders cannot', async () => {
    expect((await leader.patch(`/profiles/${ids.leader}`, { nickname: 'Cap' })).status).toBe(403)
    expect((await admin.patch(`/profiles/${ids.leader}`, { nickname: '  Cap  ' })).data.nickname).toBe('Cap')
    expect((await admin.get('/profiles')).data.find((p: { id: string }) => p.id === ids.leader).nickname).toBe('Cap')
    expect((await admin.patch(`/profiles/${ids.leader}`, { nickname: '' })).data.nickname).toBeNull()
  })
})

describe('deleting scouts', () => {
  it('only an inactive scout can be deleted, and only by the admin', async () => {
    const kid = (await admin.post('/children', { full_name: 'Temp Scout', section_id: ids.ashbal })).data.id
    expect((await admin.del(`/children/${kid}`)).status).toBe(400)
    expect((await leader.del(`/children/${kid}`)).status).toBe(403)
    expect((await admin.patch(`/children/${kid}`, { active: false })).status).toBe(200)
    expect((await admin.del(`/children/${kid}`)).status).toBe(200)
  })
  it('only a deactivated leader can be deleted', async () => {
    const lid = (await admin.post('/profiles', { full_name: 'Temp Leader', email: 'temp@example.com', password: 'temp-pass-1' })).data.id
    expect((await admin.del(`/profiles/${lid}`)).status).toBe(400)
    expect((await admin.patch(`/profiles/${lid}`, { active: false })).status).toBe(200)
    expect((await admin.del(`/profiles/${lid}`)).status).toBe(200)
    expect((await client().post('/auth/login', { email: 'temp@example.com', password: 'temp-pass-1' })).status).toBe(404)
  })
})

describe('deactivation', () => {
  it('a deactivated leader is locked out immediately', async () => {
    expect((await admin.patch(`/profiles/${ids.leader}`, { active: false })).status).toBe(200)
    expect((await leader.get('/children')).status).toBe(401)
    expect((await leader.post('/auth/login', { email: 'leader@example.com', password: 'leader-pass' })).status).toBe(403)
  })
  it('the admin cannot demote themself', async () => {
    const me = (await admin.get('/me')).data
    expect((await admin.patch(`/profiles/${me.id}`, { is_admin: false })).status).toBe(400)
  })
})

describe('sign-up with admin approval', () => {
  const newbie = client()
  let id = ''
  it('registers a pending account that cannot sign in yet, and tells the admin', async () => {
    outbox.length = 0
    const r = await newbie.post('/auth/register', { full_name: 'New Leader', email: 'New@Example.com', password: 'newbie-pass' })
    expect(r.status).toBe(201)
    expect(outbox.some((m) => m.to === 'admin@example.com')).toBe(true)
    const login = await newbie.post('/auth/login', { email: 'new@example.com', password: 'newbie-pass' })
    expect(login.status).toBe(403)
    expect(login.data.error).toBe('account_pending')
    expect((await newbie.post('/auth/register', { full_name: 'Again', email: 'new@example.com', password: 'newbie-pass' })).status).toBe(409)
    id = (await admin.get('/profiles')).data.find((p: { email: string }) => p.email === 'new@example.com').id
  })
  it('the admin approves it', async () => {
    expect((await admin.post(`/profiles/${id}/approve`)).status).toBe(200)
    expect((await newbie.post('/auth/login', { email: 'new@example.com', password: 'newbie-pass' })).status).toBe(200)
    // An active leader can't be deleted: deactivate first.
    expect((await admin.del(`/profiles/${id}`)).status).toBe(400)
  })
  it('rejecting deletes a pending sign-up', async () => {
    await client().post('/auth/register', { full_name: 'Spam', email: 'spam@example.com', password: 'spam-pass-1' })
    const spam = (await admin.get('/profiles')).data.find((p: { email: string }) => p.email === 'spam@example.com')
    // A plain leader (the newly approved one) can't approve or reject.
    expect((await newbie.post(`/profiles/${spam.id}/approve`)).status).toBe(403)
    expect((await newbie.del(`/profiles/${spam.id}`)).status).toBe(403)
    expect((await admin.del(`/profiles/${spam.id}`)).status).toBe(200)
    expect((await client().post('/auth/login', { email: 'spam@example.com', password: 'spam-pass-1' })).status).toBe(404)
  })
})

describe('forgot password (emailed code)', () => {
  const codeFrom = (to: string) => outbox.filter((m) => m.to === to).at(-1)!.text.match(/\b(\d{6})\b/)![1]

  it('says when an email has no account, and sends nothing', async () => {
    outbox.length = 0
    const r = await client().post('/auth/forgot', { email: 'nobody@example.com' })
    expect(r.status).toBe(404)
    expect(r.data.error).toBe('email_not_found')
    expect(outbox).toHaveLength(0)
  })
  it('tells sign-in when the email is not registered (vs. a wrong password)', async () => {
    const r = await client().post('/auth/login', { email: 'nobody@example.com', password: 'whatever-1' })
    expect(r.status).toBe(404)
    expect(r.data.error).toBe('email_not_found')
  })
  it('rejects a wrong code, then resets with the right one and signs in', async () => {
    const c = client()
    await c.post('/auth/forgot', { email: 'new@example.com' })
    const code = codeFrom('new@example.com')
    const wrong = code === '000000' ? '111111' : '000000'
    expect((await c.post('/auth/verify-code', { email: 'new@example.com', code: wrong })).status).toBe(400)
    expect((await c.post('/auth/verify-code', { email: 'new@example.com', code })).status).toBe(200)
    expect((await c.post('/auth/reset', { email: 'new@example.com', code: wrong, password: 'brand-new-pass' })).status).toBe(400)
    const r = await c.post('/auth/reset', { email: 'new@example.com', code, password: 'brand-new-pass' })
    expect(r.status).toBe(200)
    expect((await c.get('/me')).status).toBe(200)
    // The code is single-use.
    expect((await client().post('/auth/reset', { email: 'new@example.com', code, password: 'another-pass' })).status).toBe(400)
    expect((await client().post('/auth/login', { email: 'new@example.com', password: 'brand-new-pass' })).status).toBe(200)
  })
  it('locks the code after too many wrong guesses', async () => {
    // Clear the resend cooldown left by the previous test.
    const { collections } = await import('./db')
    await (await collections()).resets.deleteMany({})
    await client().post('/auth/forgot', { email: 'new@example.com' })
    const code = codeFrom('new@example.com')
    const wrong = code === '000000' ? '111111' : '000000'
    for (let i = 0; i < 5; i++) await client().post('/auth/reset', { email: 'new@example.com', code: wrong, password: 'x-password-1' })
    const r = await client().post('/auth/reset', { email: 'new@example.com', code, password: 'x-password-1' })
    expect(r.status).toBe(400)
    expect(r.data.error).toBe('too_many_attempts')
  })
})

describe('staying signed in', () => {
  const tokenFor = (userId: string, issuedSecondsAgo: number) => {
    const iat = Math.floor(Date.now() / 1000) - issuedSecondsAgo
    return new SignJWT({}).setProtectedHeader({ alg: 'HS256' }).setSubject(userId).setIssuedAt(iat)
      .setExpirationTime(iat + 180 * 86400).sign(new TextEncoder().encode(process.env.SESSION_SECRET!))
  }
  const me = (token: string) => app.request('/api/me', { headers: { Cookie: `scout_session=${token}` } })

  it('renews a session that is more than a day old, for 180 days', async () => {
    const id = (await (await collections()).users.findOne({ email: 'admin@example.com' }))!._id
    const res = await me(await tokenFor(id, 3 * 86400))
    expect(res.status).toBe(200)
    const cookie = res.headers.get('set-cookie') ?? ''
    expect(cookie).toContain('scout_session=')
    expect(cookie).toMatch(/Max-Age=15552000/)
  })
  it('does not reissue a fresh session on every request', async () => {
    const id = (await (await collections()).users.findOne({ email: 'admin@example.com' }))!._id
    const res = await me(await tokenFor(id, 60))
    expect(res.status).toBe(200)
    expect(res.headers.get('set-cookie')).toBeNull()
  })
})

describe('evaluations', () => {
  const scorer = client()
  it('counts only the best 2 of 3 scores towards the total, capped at the season maximum', async () => {
    await admin.post('/profiles', { full_name: 'Eval Leader', email: 'eval@example.com', password: 'eval-pass-1' })
    expect((await scorer.post('/auth/login', { email: 'eval@example.com', password: 'eval-pass-1' })).status).toBe(200)
    const season = (await admin.get('/seasons')).data.find((x: { is_current: boolean }) => x.is_current)
    const sections = (await admin.get('/sections')).data
    const child = (await admin.post('/children', { full_name: 'Eval Kid', section_id: sections[0].id })).data
    const before = (await scorer.get(`/leaderboard?season=${season.id}`)).data.find((r: { child_id: string }) => r.child_id === child.id)
    expect(before.evaluation).toBe(0)

    for (const [round, score] of [[1, 12], [2, 18], [3, 15]]) {
      expect((await scorer.put('/evaluations', { season_id: season.id, child_id: child.id, round, score })).status).toBe(200)
    }
    // Re-saving a round replaces its score rather than adding another.
    expect((await scorer.put('/evaluations', { season_id: season.id, child_id: child.id, round: 1, score: 10 })).status).toBe(200)
    const row = (await scorer.get(`/leaderboard?season=${season.id}`)).data.find((r: { child_id: string }) => r.child_id === child.id)
    expect(row.evaluation).toBe(33)       // 18 + 15; the 10 is dropped
    expect(row.total).toBe(before.total + 33)

    expect((await scorer.put('/evaluations', { season_id: season.id, child_id: child.id, round: 2, score: 21 })).status).toBe(400) // default max 20
    expect((await scorer.put('/evaluations', { season_id: season.id, child_id: child.id, round: 4, score: 5 })).status).toBe(400)
    expect((await scorer.patch(`/seasons/${season.id}`, { eval_max: 30 })).status).toBe(403)
    expect((await admin.patch(`/seasons/${season.id}`, { eval_max: 30 })).data.eval_max).toBe(30)
    expect((await scorer.put('/evaluations', { season_id: season.id, child_id: child.id, round: 2, score: 25 })).status).toBe(200)

    // Clearing a score removes it.
    expect((await scorer.put('/evaluations', { season_id: season.id, child_id: child.id, round: 2, score: null })).status).toBe(200)
    const list = (await scorer.get(`/evaluations?season=${season.id}`)).data.filter((e: { child_id: string }) => e.child_id === child.id)
    expect(list.map((e: { round: number }) => e.round).sort()).toEqual([1, 3])
  })
})
