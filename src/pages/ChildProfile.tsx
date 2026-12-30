import { confirmDialog } from '../components/confirm'
import { useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { useT } from '../i18n'
import type { DictKey } from '../i18n/en'
import { useAuth } from '../lib/auth'
import { api } from '../lib/api'
import {
  invalidateScores, keys, useAttendance, useCategories, useChildEntries, useChildren, usePatrols, useProfileNames,
  useRatingAvgs, useSeasons, useSections, type EntryWithRefs,
} from '../lib/queries'
import { attendancePct, formatPoints, sumPoints } from '../lib/scoring'
import type { EntryKind } from '../lib/types'
import { Empty, Field, Loading, Modal, PointsBadge, StarRating } from '../components/ui'
import { PointsInput } from '../components/PointsInput'
import { PastSeasonNotice, SeasonSelect } from '../components/SeasonSelect'
import { toast, toastError } from '../components/toast'
import { BackIcon, PlusIcon, StarIcon } from '../components/icons'
import { Avatar } from './Children'
import { ChildModal } from './admin/ChildrenAdmin'
import { ageFrom } from '../lib/grades'
import type { Child } from '../lib/types'

/** The scout's personal details. Empty fields are hidden. */
function ScoutInfo({ child }: { child: Child }) {
  const { t, fmtDate } = useT()
  const age = ageFrom(child.birthdate)
  const rows: [DictKey, React.ReactNode][] = [
    ['gender', child.gender ? t(child.gender) : null],
    ['birthdate', child.birthdate ? <>{fmtDate(child.birthdate)}{age !== null && <span className="text-slate-500"> · {t('yearsOld', { n: age })}</span>}</> : null],
    ['grade', child.grade],
    ['school', child.school],
    ['educationType', child.education_type],
    ['schoolWeekend', child.school_weekend],
    ['phone', child.phone ? <a href={`tel:${child.phone}`} className="text-brand-700 hover:underline" dir="ltr">{child.phone}</a> : null],
    ['email', child.email ? <a href={`mailto:${child.email}`} className="break-all text-brand-700 hover:underline" dir="ltr">{child.email}</a> : null],
    ['address', child.address],
    ['confessionFather', child.confession_father],
  ]
  const filled = rows.filter(([, v]) => v)
  if (!filled.length) return null
  return (
    <section className="card mb-5 p-4">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">{t('scoutInfo')}</h2>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
        {filled.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-xs text-slate-500">{t(label)}</dt>
            <dd className="text-sm font-medium text-slate-800">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

const kindLabel: Record<EntryKind, DictKey> = {
  parameter: 'kindParameter',
  meeting_parameter: 'kindMeetingParameter',
  manual: 'kindManual',
  rating: 'kindRating',
}
const kindColor: Record<EntryKind, string> = {
  parameter: 'bg-sky-50 text-sky-700',
  meeting_parameter: 'bg-violet-50 text-violet-700',
  manual: 'bg-slate-100 text-slate-700',
  rating: 'bg-amber-50 text-amber-700',
}

export default function ChildProfile() {
  const { id = '' } = useParams()
  const { t, pick, fmtDate } = useT()
  const { profile, isAdmin } = useAuth()
  const [seasonId, setSeasonId] = useState<string>()
  const [modal, setModal] = useState<'points' | 'rate' | null>(null)
  const [editing, setEditing] = useState<EntryWithRefs | null>(null)
  const [editingInfo, setEditingInfo] = useState(false)
  const navigate = useNavigate()

  const { data: children, isLoading } = useChildren()
  const { data: sections } = useSections()
  const { data: patrols } = usePatrols()
  const { data: seasons } = useSeasons()
  const { data: categories } = useCategories()
  const names = useProfileNames()
  const child = children?.find((c) => c.id === id)
  const { data: entries } = useChildEntries(id, seasonId)
  const { data: avgs } = useRatingAvgs(seasonId)
  const { data: attendance } = useAttendance(seasonId, child?.section_id ?? null, null, null)
  const qc = useQueryClient()

  if (isLoading) return <Loading />
  if (!child) return <Empty text={t('childNotFound')} />

  const isCurrent = seasons?.find((s) => s.id === seasonId)?.is_current ?? false
  const att = attendance?.find((a) => a.child_id === id)
  const pct = att ? attendancePct(att.held, att.attended) : null
  const myAvgs = (avgs ?? []).filter((a) => a.child_id === id)
  const canEdit = (createdBy: string) => isAdmin || createdBy === profile?.id

  const remove = async (entry: EntryWithRefs) => {
    if (!(await confirmDialog({ title: t('delete'), message: t('confirmDelete') }))) return
    try {
      await api.del(`/entries/${entry.id}`)
      invalidateScores(qc)
      toast(t('deleted'), 'info')
    } catch (err) { toastError(err) }
  }

  const describe = (e: EntryWithRefs) => {
    const meeting = e.meeting ? `${fmtDate(e.meeting.date)}${e.meeting.title ? ` · ${e.meeting.title}` : ''}` : ''
    switch (e.kind) {
      case 'parameter': return [pick(e.parameter), meeting]
      case 'meeting_parameter': return [e.meeting_parameter?.name ?? '', meeting]
      case 'manual': return [e.reason ?? '', '']
      case 'rating': return [pick(e.category), e.reason ?? '']
    }
  }

  return (
    <>
      <div className="mb-5">
        <button onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/children'))}
          className="pressable -ms-1 inline-flex items-center gap-0.5 text-sm font-medium text-brand-700">
          <BackIcon size={18} className="rtl:-scale-x-100" />{t('childrenTitle')}
        </button>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4">
            <Avatar child={child} size="lg" />
            <div>
              <h1 className="text-[26px] font-bold leading-tight tracking-tight">{child.full_name}</h1>
              {child.full_name_ar && <p className="text-slate-500" dir="rtl" lang="ar">{child.full_name_ar}</p>}
              <p className="mt-1 flex flex-wrap gap-1.5">
                <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-medium text-brand-700">
                  {pick(sections?.find((s) => s.id === child.section_id))}
                </span>
                {child.patrol_id && (
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                    {patrols?.find((p) => p.id === child.patrol_id)?.name}
                  </span>
                )}
                {!child.active && <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-700">{t('inactive')}</span>}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {isAdmin && <button className="btn btn-outline" onClick={() => setEditingInfo(true)}>{t('editInfo')}</button>}
            <SeasonSelect value={seasonId} onChange={setSeasonId} />
          </div>
        </div>
      </div>
      <PastSeasonNotice seasonId={seasonId} />

      <ScoutInfo child={child} />

      <div className="stagger mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="card p-4">
          <p className="text-sm text-slate-500">{t('total')}</p>
          <p className="text-3xl font-bold tabular-nums text-brand-700" dir="ltr">{sumPoints(entries ?? [])}</p>
        </div>
        <div className="card p-4">
          <p className="text-sm text-slate-500">{t('attendance')}</p>
          <p className="text-3xl font-bold tabular-nums">{pct === null ? '—' : `${pct}%`}</p>
          {att && <p className="text-xs text-slate-500" dir="ltr">{att.attended} / {att.held}</p>}
        </div>
        <div className="card space-y-1.5 p-4">
          <p className="text-sm text-slate-500">{t('ratingAverages')}</p>
          {(categories ?? []).filter((c) => c.active).map((c) => {
            const a = myAvgs.find((x) => x.category_id === c.id)
            return (
              <div key={c.id} className="flex items-center justify-between gap-2 text-sm">
                <span>{pick(c)}</span>
                {a ? <span className="flex items-center gap-1.5"><StarRating value={a.avg_stars} size="sm" /><span className="text-xs text-slate-500">({a.ratings_count})</span></span> : <span className="text-slate-300">—</span>}
              </div>
            )
          })}
        </div>
      </div>

      {isCurrent && (
        <div className="mb-6 flex gap-2">
          <button className="btn btn-primary flex-1 sm:flex-none" onClick={() => setModal('points')}><PlusIcon size={16} />{t('addPoints')}</button>
          <button className="btn btn-outline flex-1 sm:flex-none" onClick={() => setModal('rate')}><StarIcon size={16} className="text-amber-400" filled />{t('rate')}</button>
        </div>
      )}

      <h2 className="mb-3 text-lg font-semibold">{t('history')}</h2>
      {!entries ? <Loading /> : entries.length === 0 ? <Empty /> : (
        <ul className="stagger card divide-y divide-black/[0.05]">
          {entries.map((e) => {
            const [main, sub] = describe(e)
            return (
              <li key={e.id} className="flex items-start gap-3 p-3.5">
                <PointsBadge points={e.points} />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${kindColor[e.kind]}`}>{t(kindLabel[e.kind])}</span>
                    <span className="font-medium">{main}</span>
                    {e.kind === 'rating' && e.stars && <StarRating value={e.stars} size="sm" />}
                  </p>
                  {sub && <p className="text-sm text-slate-600">{sub}</p>}
                  <p className="mt-0.5 text-xs text-slate-400">{names.get(e.created_by)} · {fmtDate(e.created_at)}</p>
                </div>
                {canEdit(e.created_by) && (
                  <div className="row-actions shrink-0">
                    {(e.kind === 'manual' || e.kind === 'rating') && (
                      <button className="btn btn-soft btn-sm" onClick={() => setEditing(e)}>{t('edit')}</button>
                    )}
                    <button className="btn btn-danger btn-sm" onClick={() => remove(e)}>{t('delete')}</button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {modal === 'points' && <AddPointsModal childId={id} onClose={() => setModal(null)} />}
      {modal === 'rate' && <RateModal childId={id} onClose={() => setModal(null)} />}
      {editing && <EditEntryModal entry={editing} onClose={() => setEditing(null)} />}
      {editingInfo && (
        <ChildModal child={child} onClose={() => setEditingInfo(false)}
          onSaved={() => qc.invalidateQueries({ queryKey: keys.children })} />
      )}
    </>
  )
}

function AddPointsModal({ childId, onClose }: { childId: string; onClose: () => void }) {
  const { t } = useT()
  const qc = useQueryClient()
  const [points, setPoints] = useState(5)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const childName = useChildren().data?.find((c) => c.id === childId)?.full_name ?? ''

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!points) return toast(t('invalidPoints'), 'warning')
    if (!reason.trim()) return toast(t('reasonRequired'), 'warning')
    setBusy(true)
    try {
      await api.post('/entries', { child_id: childId, kind: 'manual', points, reason: reason.trim() })
      invalidateScores(qc)
      toast(t('toastPointsAdded', { points: formatPoints(points), name: childName }), points > 0 ? 'ok' : 'warning')
      onClose()
    } catch (err) { toastError(err) } finally { setBusy(false) }
  }

  return (
    <Modal title={t('addPoints')} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label={t('points')} hint={t('pointsHint')}>
          <PointsInput value={points} onChange={setPoints} />
        </Field>
        <Field label={t('reason')}>
          <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} required autoFocus />
        </Field>
        <button className="btn btn-primary w-full" disabled={busy}>{t('save')}</button>
      </form>
    </Modal>
  )
}

function RateModal({ childId, onClose }: { childId: string; onClose: () => void }) {
  const { t, pick } = useT()
  const qc = useQueryClient()
  const { data: categories } = useCategories()
  const [stars, setStars] = useState<Record<string, number>>({})
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const active = (categories ?? []).filter((c) => c.active)
  const childName = useChildren().data?.find((c) => c.id === childId)?.full_name ?? ''

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const rows = Object.entries(stars).filter(([, s]) => s > 0).map(([category_id, s]) => ({
      child_id: childId, kind: 'rating' as const, category_id, stars: s, reason: note.trim() || null,
    }))
    if (!rows.length) return toast(t('pickAtLeastOne'), 'warning')
    setBusy(true)
    try {
      await api.post('/entries', rows)
      invalidateScores(qc)
      toast(t('toastRatingSaved', { name: childName }))
      onClose()
    } catch (err) { toastError(err) } finally { setBusy(false) }
  }

  return (
    <Modal title={t('rate')} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-slate-500">{t('rateHint')}</p>
        {active.map((c) => (
          <div key={c.id} className="flex items-center justify-between gap-3">
            <div>
              <p className="font-medium">{pick(c)}</p>
              <p className="text-xs text-slate-500" dir="ltr">★ × {c.points_per_star}{stars[c.id] ? ` = +${stars[c.id] * c.points_per_star}` : ''}</p>
            </div>
            <StarRating value={stars[c.id] ?? 0} onChange={(v) => setStars({ ...stars, [c.id]: v })} />
          </div>
        ))}
        <Field label={t('note')}>
          <input className="input" value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <button className="btn btn-primary w-full" disabled={busy}>{t('save')}</button>
      </form>
    </Modal>
  )
}

function EditEntryModal({ entry, onClose }: { entry: EntryWithRefs; onClose: () => void }) {
  const { t, pick } = useT()
  const qc = useQueryClient()
  const [points, setPoints] = useState(entry.points)
  const [stars, setStars] = useState(entry.stars ?? 0)
  const [reason, setReason] = useState(entry.reason ?? '')
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    let patch: Record<string, unknown>
    if (entry.kind === 'manual') {
      if (!points) return toast(t('invalidPoints'), 'warning')
      if (!reason.trim()) return toast(t('reasonRequired'), 'warning')
      patch = { points, reason: reason.trim() }
    } else {
      if (!stars) return toast(t('pickAtLeastOne'), 'warning')
      patch = { stars, reason: reason.trim() || null }
    }
    setBusy(true)
    try {
      await api.patch(`/entries/${entry.id}`, patch)
      invalidateScores(qc)
      toast(t('toastEntryUpdated'))
      onClose()
    } catch (err) { toastError(err) } finally { setBusy(false) }
  }

  return (
    <Modal title={t('editEntry')} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {entry.kind === 'manual' ? (
          <>
            <Field label={t('points')}><PointsInput value={points} onChange={setPoints} /></Field>
            <Field label={t('reason')}><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} required /></Field>
          </>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <span className="font-medium">{pick(entry.category)}</span>
              <StarRating value={stars} onChange={setStars} />
            </div>
            <Field label={t('note')}><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          </>
        )}
        <button className="btn btn-primary w-full" disabled={busy}>{t('save')}</button>
      </form>
    </Modal>
  )
}
