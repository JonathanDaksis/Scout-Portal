// Score-entry rules (what the SQL triggers used to do) and the aggregate reports.
import type { Filter } from 'mongodb'
import { collections, newId, now, out, type Stored, type UserDoc } from './db.js'
import { badRequest, forbidden, int, notFound, optStr, str } from './errors.js'
import { EVAL_COUNTED, type EntryKind, type ScoreEntry } from '../src/lib/types.js'
import { bestOf } from '../src/lib/scoring.js'

type EntryDoc = Stored<ScoreEntry>
const KINDS: EntryKind[] = ['parameter', 'meeting_parameter', 'manual', 'rating']

export const canChange = (user: UserDoc, createdBy: string) => user.is_admin || user._id === createdBy

export async function currentSeasonId(): Promise<string> {
  const { seasons } = await collections()
  const season = await seasons.findOne({ is_current: true })
  if (!season) throw badRequest('There is no current season')
  return season._id
}

/**
 * Validates a new entry and fills in author, season and the points snapshot.
 * Points always come from the server (parameter / multiplier value right now), never from the client,
 * except for manual entries.
 */
export async function prepareEntry(input: Record<string, unknown>, user: UserDoc, seasonCache: { id?: string }): Promise<EntryDoc> {
  const c = await collections()
  const kind = input.kind as EntryKind
  if (!KINDS.includes(kind)) throw badRequest('Invalid entry type')

  const childId = str(input.child_id, 'child_id')
  if (!(await c.children.findOne({ _id: childId }, { projection: { _id: 1 } }))) throw notFound('Child not found')

  const ts = now()
  const doc: EntryDoc = {
    _id: newId(), child_id: childId, season_id: '', meeting_id: null, kind,
    parameter_id: null, meeting_parameter_id: null, category_id: null, stars: null,
    points: 0, reason: null, created_by: user._id, created_at: ts, updated_at: ts,
  }

  if (kind === 'parameter' || kind === 'meeting_parameter') {
    const meetingId = str(input.meeting_id, 'meeting_id')
    const meeting = await c.meetings.findOne({ _id: meetingId })
    if (!meeting) throw notFound('Meeting not found')
    doc.meeting_id = meetingId
    doc.season_id = meeting.season_id

    if (kind === 'parameter') {
      const param = await c.parameters.findOne({ _id: str(input.parameter_id, 'parameter_id') })
      if (!param) throw notFound('Parameter not found')
      doc.parameter_id = param._id
      doc.points = param.points
    } else {
      const mp = await c.meetingParameters.findOne({ _id: str(input.meeting_parameter_id, 'meeting_parameter_id') })
      if (!mp || mp.meeting_id !== meetingId) throw notFound('Weekly parameter not found')
      doc.meeting_parameter_id = mp._id
      doc.points = mp.points
    }
    return doc
  }

  doc.season_id = seasonCache.id ??= await currentSeasonId()

  if (kind === 'manual') {
    doc.points = int(input.points, 'points')
    if (doc.points === 0) throw badRequest('points must not be 0')
    doc.reason = str(input.reason, 'reason', { max: 500 })
  } else {
    const category = await c.categories.findOne({ _id: str(input.category_id, 'category_id') })
    if (!category) throw notFound('Rating category not found')
    doc.category_id = category._id
    doc.stars = int(input.stars, 'stars', { min: 1, max: 5 })
    doc.points = doc.stars * category.points_per_star
    doc.reason = optStr(input.reason, 'reason')
  }
  return doc
}

/** Applies an edit. Only manual points/reason and rating stars/note can change. */
export async function updateEntry(id: string, patch: Record<string, unknown>, user: UserDoc) {
  const c = await collections()
  const old = await c.entries.findOne({ _id: id })
  if (!old) throw notFound('Entry not found')
  if (!canChange(user, old.created_by)) throw forbidden('Only the leader who entered this (or the admin) can change it')

  const set: Partial<EntryDoc> = { updated_at: now() }
  if (old.kind === 'manual') {
    if (patch.points !== undefined) {
      set.points = int(patch.points, 'points')
      if (set.points === 0) throw badRequest('points must not be 0')
    }
    if (patch.reason !== undefined) set.reason = str(patch.reason, 'reason', { max: 500 })
  } else if (old.kind === 'rating') {
    if (patch.stars !== undefined) {
      set.stars = int(patch.stars, 'stars', { min: 1, max: 5 })
      const category = await c.categories.findOne({ _id: old.category_id! })
      set.points = set.stars * (category?.points_per_star ?? old.points / (old.stars || 1))
    }
    if (patch.reason !== undefined) set.reason = optStr(patch.reason, 'reason')
  } else {
    throw badRequest('Meeting ticks cannot be edited; untick instead')
  }

  const updated = await c.entries.findOneAndUpdate({ _id: id }, { $set: set }, { returnDocument: 'after' })
  await c.audit.insertOne({ _id: newId(), action: 'UPDATE', old_data: old, new_data: updated, user_id: user._id, at: now() })
  return out(updated!)
}

export async function insertEntries(docs: EntryDoc[], user: UserDoc) {
  if (!docs.length) return []
  const c = await collections()
  await c.entries.insertMany(docs)
  await c.audit.insertMany(docs.map((d) => ({ _id: newId(), action: 'INSERT' as const, old_data: null, new_data: d, user_id: user._id, at: d.created_at })))
  return docs.map(out)
}

/** Deletes entries matching a filter and records each deletion in the audit log. */
export async function removeEntries(filter: Filter<EntryDoc>, user: UserDoc) {
  const c = await collections()
  const docs = await c.entries.find(filter).toArray()
  if (!docs.length) return 0
  await c.entries.deleteMany({ _id: { $in: docs.map((d) => d._id) } })
  const at = now()
  await c.audit.insertMany(docs.map((d) => ({ _id: newId(), action: 'DELETE' as const, old_data: d, new_data: null, user_id: user._id, at })))
  return docs.length
}

/** Entries plus the names they refer to (parameter, weekly parameter, category, meeting). */
export async function withRefs(entries: EntryDoc[]) {
  const c = await collections()
  const ids = (key: keyof EntryDoc) => [...new Set(entries.map((e) => e[key]).filter(Boolean) as string[])]
  const [params, weekly, cats, meetings] = await Promise.all([
    c.parameters.find({ _id: { $in: ids('parameter_id') } }).toArray(),
    c.meetingParameters.find({ _id: { $in: ids('meeting_parameter_id') } }).toArray(),
    c.categories.find({ _id: { $in: ids('category_id') } }).toArray(),
    c.meetings.find({ _id: { $in: ids('meeting_id') } }).toArray(),
  ])
  const pm = new Map(params.map((p) => [p._id, p]))
  const wm = new Map(weekly.map((w) => [w._id, w]))
  const cm = new Map(cats.map((x) => [x._id, x]))
  const mm = new Map(meetings.map((m) => [m._id, m]))
  return entries.map((e) => {
    const p = e.parameter_id ? pm.get(e.parameter_id) : undefined
    const w = e.meeting_parameter_id ? wm.get(e.meeting_parameter_id) : undefined
    const cat = e.category_id ? cm.get(e.category_id) : undefined
    const m = e.meeting_id ? mm.get(e.meeting_id) : undefined
    return {
      ...out(e),
      parameter: p ? { name_en: p.name_en, name_ar: p.name_ar } : null,
      meeting_parameter: w ? { name: w.name } : null,
      category: cat ? { name_en: cat.name_en, name_ar: cat.name_ar } : null,
      meeting: m ? { date: m.date, title: m.title } : null,
    }
  })
}

// ── reports ─────────────────────────────────────────────────────────

export async function leaderboard(seasonId: string) {
  const c = await collections()
  const [children, sums, evals] = await Promise.all([
    c.children.find().toArray(),
    c.entries.aggregate<{ _id: string; total: number }>([
      { $match: { season_id: seasonId } },
      { $group: { _id: '$child_id', total: { $sum: '$points' } } },
    ]).toArray(),
    c.evaluations.find({ season_id: seasonId }).toArray(),
  ])
  const totals = new Map(sums.map((s) => [s._id, s.total]))
  const scores = new Map<string, number[]>()
  for (const e of evals) scores.set(e.child_id, [...(scores.get(e.child_id) ?? []), e.score])
  return children.map((ch) => {
    const evaluation = bestOf(scores.get(ch._id) ?? [], EVAL_COUNTED)
    return {
      child_id: ch._id, full_name: ch.full_name, section_id: ch.section_id, patrol_id: ch.patrol_id, active: ch.active,
      season_id: seasonId, total: (totals.get(ch._id) ?? 0) + evaluation, evaluation,
    }
  })
}

export async function ratingAverages(seasonId: string) {
  const c = await collections()
  const rows = await c.entries.aggregate<{ _id: { child_id: string; category_id: string }; avg: number; count: number }>([
    { $match: { season_id: seasonId, kind: 'rating' } },
    { $group: { _id: { child_id: '$child_id', category_id: '$category_id' }, avg: { $avg: '$stars' }, count: { $sum: 1 } } },
  ]).toArray()
  return rows.map((r) => ({
    child_id: r._id.child_id, category_id: r._id.category_id, season_id: seasonId,
    avg_stars: Math.round(r.avg * 100) / 100, ratings_count: r.count,
  }))
}

const localToday = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Meetings held (up to today) vs. meetings where "Attended" was ticked, per child. */
export async function attendance(seasonId: string, sectionId: string | null, from: string | null, to: string | null) {
  const c = await collections()
  const dateFilter: Record<string, string> = { $lte: localToday() }
  if (from) dateFilter.$gte = from
  if (to && to < dateFilter.$lte) dateFilter.$lte = to

  const meetings = await c.meetings.find({ season_id: seasonId, ...(sectionId ? { section_id: sectionId } : {}), date: dateFilter }).toArray()
  const heldBySection = new Map<string, number>()
  for (const m of meetings) heldBySection.set(m.section_id, (heldBySection.get(m.section_id) ?? 0) + 1)

  const attendedParam = await c.parameters.findOne({ code: 'attended' })
  const counts = attendedParam && meetings.length
    ? await c.entries.aggregate<{ _id: string; n: number }>([
        { $match: { kind: 'parameter', parameter_id: attendedParam._id, meeting_id: { $in: meetings.map((m) => m._id) } } },
        { $group: { _id: '$child_id', n: { $sum: 1 } } },
      ]).toArray()
    : []
  const attended = new Map(counts.map((x) => [x._id, x.n]))

  const children = await c.children.find(sectionId ? { section_id: sectionId } : {}).toArray()
  return children.map((ch) => ({ child_id: ch._id, held: heldBySection.get(ch.section_id) ?? 0, attended: attended.get(ch._id) ?? 0 }))
}
