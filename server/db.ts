import { MongoClient, type Db } from 'mongodb'
import type {
  Child, Evaluation, Lang, Meeting, MeetingParameter, Parameter, Patrol, RatingCategory, ScoreEntry, Season, Section,
} from '../src/lib/types'

/** A document as stored in MongoDB: the API's `id` is kept as a string `_id`. */
export type Stored<T extends { id: string }> = Omit<T, 'id'> & { _id: string }

export interface UserDoc {
  _id: string
  email: string
  full_name: string
  password_hash: string
  is_admin: boolean
  active: boolean
  language: Lang
  created_at: string
  /** Signed up from the login page and waiting for an admin to approve. */
  pending?: boolean
  /** The leader's default group (section); Meetings, Scouts and Leaderboard open on it. */
  section_id?: string | null
  /** A short nickname the admin sets for the leader. */
  nickname?: string | null
}

/** A one-time password-reset code (stored hashed; MongoDB deletes it after expires_at). */
export interface ResetDoc {
  _id: string          // the user's id: one live code per user
  code_hash: string
  expires_at: Date
  sent_at: string
  attempts: number
}

export interface AuditDoc {
  _id: string
  action: 'INSERT' | 'UPDATE' | 'DELETE'
  old_data: Stored<ScoreEntry> | null
  new_data: Stored<ScoreEntry> | null
  user_id: string
  at: string
}

// Reuse one client across hot reloads (dev) and warm serverless invocations (Vercel).
const g = globalThis as unknown as { __scoutMongo?: Promise<MongoClient> }

const dbName = () => process.env.MONGODB_DB || 'scouts'

export async function getDb(): Promise<Db> {
  const uri = process.env.MONGODB_URI
  if (!uri) throw new Error('MONGODB_URI is not set. Add it to .env (see README).')
  if (!g.__scoutMongo) {
    g.__scoutMongo = new MongoClient(uri).connect().then(async (client) => {
      await ensureIndexes(client.db(dbName()))
      return client
    })
    g.__scoutMongo.catch(() => { g.__scoutMongo = undefined })
  }
  return (await g.__scoutMongo).db(dbName())
}

export async function closeDb() {
  if (g.__scoutMongo) {
    await (await g.__scoutMongo).close()
    g.__scoutMongo = undefined
  }
}

export async function collections() {
  const db = await getDb()
  return {
    users: db.collection<UserDoc>('users'),
    sections: db.collection<Stored<Section>>('sections'),
    patrols: db.collection<Stored<Patrol>>('patrols'),
    children: db.collection<Stored<Child>>('children'),
    seasons: db.collection<Stored<Season>>('seasons'),
    parameters: db.collection<Stored<Parameter>>('parameters'),
    categories: db.collection<Stored<RatingCategory>>('rating_categories'),
    meetings: db.collection<Stored<Meeting>>('meetings'),
    meetingParameters: db.collection<Stored<MeetingParameter>>('meeting_parameters'),
    entries: db.collection<Stored<ScoreEntry>>('score_entries'),
    evaluations: db.collection<Stored<Evaluation>>('evaluations'),
    audit: db.collection<AuditDoc>('audit_log'),
    resets: db.collection<ResetDoc>('password_resets'),
  }
}

async function ensureIndexes(db: Db) {
  await Promise.all([
    db.collection('users').createIndex({ email: 1 }, { unique: true }),
    db.collection('sections').createIndex({ code: 1 }, { unique: true }),
    db.collection('patrols').createIndex({ section_id: 1, name: 1 }, { unique: true }),
    db.collection('children').createIndex({ section_id: 1 }),
    db.collection('seasons').createIndex({ is_current: 1 }, { unique: true, partialFilterExpression: { is_current: true } }),
    db.collection('parameters').createIndex({ code: 1 }, { unique: true, partialFilterExpression: { code: { $type: 'string' } } }),
    db.collection('meetings').createIndex({ season_id: 1, date: -1 }),
    db.collection('meeting_parameters').createIndex({ meeting_id: 1 }),
    db.collection('score_entries').createIndex({ child_id: 1, season_id: 1 }),
    db.collection('score_entries').createIndex({ meeting_id: 1 }),
    db.collection('score_entries').createIndex({ season_id: 1, kind: 1 }),
    // A child can be ticked for the same parameter only once per meeting.
    db.collection('score_entries').createIndex({ meeting_id: 1, child_id: 1, parameter_id: 1 },
      { unique: true, partialFilterExpression: { kind: 'parameter' } }),
    db.collection('score_entries').createIndex({ meeting_parameter_id: 1, child_id: 1 },
      { unique: true, partialFilterExpression: { kind: 'meeting_parameter' } }),
    // One score per scout per evaluation round per season.
    db.collection('evaluations').createIndex({ season_id: 1, child_id: 1, round: 1 }, { unique: true }),
    db.collection('audit_log').createIndex({ at: -1 }),
    db.collection('password_resets').createIndex({ expires_at: 1 }, { expireAfterSeconds: 0 }),
  ])
}

export const newId = () => crypto.randomUUID()
export const now = () => new Date().toISOString()

/** Convert a stored document to the API shape (`_id` → `id`). */
export function out<T extends { _id: string }>(doc: T): Omit<T, '_id'> & { id: string } {
  const { _id, ...rest } = doc
  return { id: _id, ...rest }
}
