import bcrypt from 'bcryptjs'
import { SignJWT, jwtVerify } from 'jose'
import type { Context } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { createMiddleware } from 'hono/factory'
import { collections, type UserDoc } from './db.js'
import { HttpError, forbidden } from './errors.js'

const COOKIE = 'scout_session'
/** Sign-ins last 180 days and renew while the app is in use, so active leaders never have to sign in again. */
const MAX_AGE_SECONDS = 60 * 60 * 24 * 180
const RENEW_AFTER_SECONDS = 60 * 60 * 24

export type Env = { Variables: { user: UserDoc } }

function secret() {
  const s = process.env.SESSION_SECRET
  if (!s || s.length < 32) throw new Error('SESSION_SECRET is not set (needs 32+ random characters). See README.')
  return new TextEncoder().encode(s)
}

export const hashPassword = (password: string) => bcrypt.hash(password, 10)
export const checkPassword = (password: string, hash: string) => bcrypt.compare(password, hash)

export function validPassword(v: unknown): string {
  const p = typeof v === 'string' ? v : ''
  if (p.length < 8) throw new HttpError(400, 'Password must be at least 8 characters')
  if (p.length > 200) throw new HttpError(400, 'Password is too long')
  return p
}

export async function startSession(c: Context, userId: string) {
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE_SECONDS}s`)
    .sign(secret())
  setCookie(c, COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'Lax',
    path: '/',
    maxAge: MAX_AGE_SECONDS,
  })
}

export const endSession = (c: Context) => deleteCookie(c, COOKIE, { path: '/' })

/** Loads the signed-in user on every request so deactivation takes effect immediately. */
export const requireUser = createMiddleware<Env>(async (c, next) => {
  const token = getCookie(c, COOKIE)
  if (!token) throw new HttpError(401, 'Not signed in')
  let userId: string | undefined
  let issuedAt = 0
  try {
    const { payload } = await jwtVerify(token, secret())
    userId = payload.sub
    issuedAt = payload.iat ?? 0
  } catch {
    throw new HttpError(401, 'Not signed in')
  }
  const { users } = await collections()
  const user = userId ? await users.findOne({ _id: userId }) : null
  if (!user || !user.active) throw new HttpError(401, 'Not signed in')
  c.set('user', user)
  // Sliding expiry: once a day, hand out a fresh 180-day session.
  if (Date.now() / 1000 - issuedAt > RENEW_AFTER_SECONDS) await startSession(c, user._id)
  await next()
})

export const requireAdmin = createMiddleware<Env>(async (c, next) => {
  if (!c.get('user').is_admin) throw forbidden()
  await next()
})

/** The user as the API returns it (never includes the password hash). */
export function publicUser(u: UserDoc) {
  return { id: u._id, email: u.email, full_name: u.full_name, is_admin: u.is_admin, active: u.active, language: u.language, pending: Boolean(u.pending), section_id: u.section_id ?? null, nickname: u.nickname ?? null }
}
