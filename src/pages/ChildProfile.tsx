import { confirmDialog } from '../components/confirm'
import { useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { useT } from '../i18n'
import type { DictKey } from '../i18n/en'
import { useAuth } from '../lib/auth'
import { api } from '../lib/api'
import {
  invalidateScores, keys, useAttendance, useChildEntries, useChildren, useEvaluations, useMeetings, usePatrols,
  useProfileNames, useSeasons, useSections, type EntryWithRefs,
} from '../lib/queries'
import { attendancePct, bestOf, formatPoints, sumPoints } from '../lib/scoring'
import { EVAL_COUNTED, EVAL_MAX_DEFAULT, EVAL_ROUNDS, type Evaluation } from '../lib/types'
import { Empty, Field, HERO_BTN, Hero, Loading, Modal, PointsBadge, StarRating } from '../components/ui'
import { PointsInput } from '../components/PointsInput'
import { PastSeasonNotice, SeasonSelect } from '../components/SeasonSelect'
import { toast, toastError } from '../components/toast'
import { BackIcon, ChevronIcon, PlusIcon } from '../components/icons'
import { ChildModal } from './admin/ChildrenAdmin'
import { today } from './Meetings'
import { ageFrom } from '../lib/grades'
import type { Child } from '../lib/types'

/** The scout's personal details. Empty fields are hidden. */
function ScoutInfo({ child }: { child: Child }) {
  const { t, fmtDate } = useT()
  const age = ageFrom(child.birthdate)
  const rows: [DictKey, React.ReactNode][] = [
    ['nameArabic', child.full_name_ar ? <span dir="rtl" lang="ar">{child.full_name_ar}</span> : null],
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
  if (!filled.length) return <p className="text-sm text-slate-500">—</p>
  return (
    <dl className="card list overflow-hidden">
      {filled.map(([label, value]) => (
        <div key={label} className="flex min-h-12 items-center justify-between gap-4 px-4 py-2.5">
          <dt className="shrink-0 text-[14px] text-slate-500">{t(label)}</dt>
          <dd className="min-w-0 text-end text-[15px] font-medium text-slate-900">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

export default function ChildProfile() {
  const { id = '' } = useParams()
  const { t, pick, fmtDate, lang } = useT()
  const locale = lang === 'ar' ? 'ar-LB' : 'en-GB'
  const { profile, isAdmin } = useAuth()
  const [seasonId, setSeasonId] = useState<string>()
  const [modal, setModal] = useState<'points' | 'info' | 'evals' | null>(null)
  const [editing, setEditing] = useState<EntryWithRefs | null>(null)
  const [editingInfo, setEditingInfo] = useState(false)
  const navigate = useNavigate()

  const { data: children, isLoading } = useChildren()
  const { data: sections } = useSections()
  const { data: patrols } = usePatrols()
  const { data: seasons } = useSeasons()
  const names = useProfileNames()
  const child = children?.find((c) => c.id === id)
  const { data: entries } = useChildEntries(id, seasonId)
  const { data: meetings } = useMeetings(seasonId)
  const { data: seasonEvals } = useEvaluations(seasonId)
  const myEvals = (seasonEvals ?? []).filter((e) => e.child_id === id)
  const evalPoints = bestOf(myEvals.map((e) => e.score), EVAL_COUNTED)
  const { data: attendance } = useAttendance(seasonId, child?.section_id ?? null, null, null)
  const qc = useQueryClient()

  // Every meeting of the scout's group so far this season, with what they earned in it (nothing ticked = 0).
  const history = useMemo(() => {
    const byMeeting = new Map<string, EntryWithRefs[]>()
    for (const e of entries ?? []) if (e.meeting_id) byMeeting.set(e.meeting_id, [...(byMeeting.get(e.meeting_id) ?? []), e])
    const todayIso = today()
    return (meetings ?? [])
      .filter((m) => m.section_id === child?.section_id && (m.date <= todayIso || byMeeting.has(m.id)))
      .map((m) => ({ meeting: m, items: byMeeting.get(m.id) ?? [] }))
  }, [entries, meetings, child?.section_id])
  const other = (entries ?? []).filter((e) => !e.meeting_id)

  if (isLoading) return <Loading />
  if (!child) return <Empty text={t('childNotFound')} />

  const isCurrent = seasons?.find((s) => s.id === seasonId)?.is_current ?? false
  const att = attendance?.find((a) => a.child_id === id)
  const pct = att ? attendancePct(att.held, att.attended) : null
  const canEdit = (createdBy: string) => isAdmin || createdBy === profile?.id
  const age = ageFrom(child.birthdate)
  const total = sumPoints(entries ?? []) + evalPoints

  const remove = async (entry: EntryWithRefs) => {
    if (!(await confirmDialog({ title: t('delete'), message: t('confirmDelete') }))) return
    try {
      await api.del(`/entries/${entry.id}`)
      invalidateScores(qc)
      toast(t('deleted'), 'info')
    } catch (err) { toastError(err) }
  }

  const itemName = (e: EntryWithRefs) =>
    e.kind === 'parameter' ? pick(e.parameter) : e.kind === 'meeting_parameter' ? e.meeting_parameter?.name ?? '' : e.kind === 'rating' ? pick(e.category) : e.reason ?? ''

  return (
    <>
      <button onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/children'))}
        className="pressable -ms-1 mb-2 inline-flex min-h-9 items-center gap-0.5 text-[17px] text-brand-700">
        <BackIcon size={20} className="rtl:-scale-x-100" />{t('childrenTitle')}
      </button>

      {/* Main info: small, the rest is one tap away */}
      <Hero compact title={child.full_name}
        action={<button className={HERO_BTN} onClick={() => setModal('info')}>{t('fullInfo')}</button>}>
        <p className="mt-2 flex flex-wrap items-center gap-2 text-[13px] text-[#ffffffbf]">
          <span className="rounded-full bg-[#ffffff26] px-2.5 py-0.5 font-semibold text-[#fff]">{pick(sections?.find((s) => s.id === child.section_id))}</span>
          {child.patrol_id && <span>{patrols?.find((p) => p.id === child.patrol_id)?.name}</span>}
          {age !== null && <span>{t('yearsOld', { n: age })}</span>}
          {!child.active && <span className="rounded-full bg-[#f05252] px-2.5 py-0.5 font-semibold text-[#fff]">{t('inactive')}</span>}
        </p>
        <dl className="mt-5 grid grid-cols-3 divide-x divide-[#ffffff1f] overflow-hidden rounded-2xl bg-[#ffffff12] rtl:divide-x-reverse">
          <div className="px-2 py-3 text-center">
            <dd className="text-[24px] leading-none font-bold tabular-nums" dir="ltr">{total}</dd>
            <dt className="mt-1.5 text-[12px] text-[#ffffffbf]">{t('total')}</dt>
          </div>
          <div className="px-2 py-3 text-center">
            <dd className="text-[24px] leading-none font-bold tabular-nums">{pct === null ? '—' : `${pct}%`}</dd>
            <dt className="mt-1.5 text-[12px] text-[#ffffffbf]">{t('attendance')}</dt>
          </div>
          <button type="button" onClick={() => setModal('evals')} className="pressable px-2 py-3 text-center transition-colors hover:bg-[#ffffff12]">
            <dd className="text-[24px] leading-none font-bold tabular-nums" dir="ltr">{evalPoints}</dd>
            <dt className="mt-1.5 inline-flex items-center gap-0.5 text-[12px] text-[#fff]">
              {t('navEvaluations')}<ChevronIcon size={12} className="rtl:-scale-x-100" />
            </dt>
          </button>
        </dl>
      </Hero>

      {/* Lined up under the card's right edge (Full info) */}
      <div className="-mt-2 mb-5 flex flex-wrap items-center gap-2">
        <SeasonSelect value={seasonId} onChange={setSeasonId} />
        {isCurrent && <button className="btn btn-primary btn-sm ms-auto px-3" onClick={() => setModal('points')}><PlusIcon size={14} />{t('addPoints')}</button>}
      </div>
      <PastSeasonNotice seasonId={seasonId} />

      {/* Meeting by meeting: what they got and who entered it */}
      <section className="mb-6">
        <h2 className="group-title">{t('meetingHistory')}</h2>
        {!entries || !meetings ? <Loading rows={3} /> : history.length === 0 ? <Empty /> : (
          <ul className="stagger card list overflow-hidden">
            {history.map(({ meeting: m, items }) => {
              const d = new Date(m.date + 'T00:00')
              const pts = sumPoints(items)
              const by = [...new Set(items.map((e) => names.get(e.created_by)).filter(Boolean))]
              return (
                <li key={m.id}>
                  <Link to={`/meetings/${m.id}`} className="row items-start py-3">
                    <span className="flex size-11 shrink-0 flex-col items-center justify-center rounded-xl bg-brand-600/10 text-brand-700" aria-hidden>
                      <span className="text-[17px] leading-none font-bold tabular-nums">{d.getDate()}</span>
                      <span className="mt-0.5 text-[10px] leading-none font-semibold uppercase">{d.toLocaleDateString(locale, { month: 'short' })}</span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-3">
                        <span className="truncate text-[16px] font-semibold">{m.title || d.toLocaleDateString(locale, { weekday: 'long' })}</span>
                        <span className={`shrink-0 text-[17px] font-bold tabular-nums ${pts > 0 ? 'text-emerald-700' : pts < 0 ? 'text-red-600' : 'text-slate-400'}`} dir="ltr">{formatPoints(pts)}</span>
                      </span>
                      {items.length === 0 ? (
                        <span className="mt-1 block text-[13px] text-slate-500">{t('notTicked')}</span>
                      ) : (
                        <span className="mt-1.5 flex flex-wrap gap-1.5">
                          {items.map((e) => (
                            <span key={e.id} className={`rounded-md px-2 py-0.5 text-[12px] font-medium ${e.points < 0 ? 'bg-red-50 text-red-700' : 'bg-slate-100 text-slate-700'}`}>
                              {itemName(e)} <span dir="ltr" className="tabular-nums">{formatPoints(e.points)}</span>
                            </span>
                          ))}
                        </span>
                      )}
                      {by.length > 0 && <span className="mt-1.5 block text-[12px] text-slate-500">{t('enteredBy', { name: by.join(', ') })}</span>}
                    </span>
                    <ChevronIcon size={16} className="mt-1 shrink-0 text-slate-400 rtl:-scale-x-100" />
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {/* Points given outside meetings (and older star ratings) */}
      {other.length > 0 && (
        <section className="mb-6">
          <h2 className="group-title">{t('otherPoints')}</h2>
          <ul className="stagger card list overflow-hidden">
            {other.map((e) => (
              <li key={e.id} className="row items-start py-3">
                <PointsBadge points={e.points} />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-[15px] font-medium">
                    {itemName(e)}
                    {e.kind === 'rating' && e.stars && <StarRating value={e.stars} size="sm" />}
                  </p>
                  {e.kind === 'rating' && e.reason && <p className="text-[13px] text-slate-600">{e.reason}</p>}
                  <p className="mt-0.5 text-[12px] text-slate-500">{t('enteredBy', { name: names.get(e.created_by) ?? '—' })} · {fmtDate(e.created_at)}</p>
                </div>
                {canEdit(e.created_by) && (
                  <div className="row-actions shrink-0">
                    {e.kind === 'manual' && <button className="btn btn-soft btn-sm" onClick={() => setEditing(e)}>{t('edit')}</button>}
                    <button className="btn btn-danger btn-sm" onClick={() => remove(e)}>{t('delete')}</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {modal === 'info' && (
        <Modal title={t('scoutInfo')} onClose={() => setModal(null)}>
          <div className="space-y-4">
            <ScoutInfo child={child} />
            {isAdmin && <button className="btn btn-outline w-full" onClick={() => { setModal(null); setEditingInfo(true) }}>{t('editInfo')}</button>}
          </div>
        </Modal>
      )}
      {modal === 'evals' && (
        <EvaluationsSheet evals={myEvals} max={seasons?.find((x) => x.id === seasonId)?.eval_max ?? EVAL_MAX_DEFAULT}
          names={names} onClose={() => setModal(null)} />
      )}
      {modal === 'points' && <AddPointsModal childId={id} onClose={() => setModal(null)} />}
      {editing && <EditEntryModal entry={editing} onClose={() => setEditing(null)} />}
      {editingInfo && (
        <ChildModal child={child} onClose={() => setEditingInfo(false)}
          onSaved={() => qc.invalidateQueries({ queryKey: keys.children })} />
      )}
    </>
  )
}

/** The 3 evaluations of the semester: score, whether it counts (best 2), who entered it and when. */
function EvaluationsSheet({ evals, max, names, onClose }: {
  evals: Evaluation[]; max: number; names: Map<string, string>; onClose: () => void
}) {
  const { t, fmtDate } = useT()
  // The best EVAL_COUNTED scores count; on a tie the earlier evaluation wins.
  const counted = new Set([...evals].sort((a, b) => b.score - a.score || a.round - b.round).slice(0, EVAL_COUNTED).map((e) => e.round))
  return (
    <Modal title={t('navEvaluations')} onClose={onClose}>
      <p className="mb-3 text-[14px] text-slate-500">{t('evalBestTwoHint', { max })}</p>
      <ul className="card list overflow-hidden">
        {Array.from({ length: EVAL_ROUNDS }, (_, i) => i + 1).map((round) => {
          const e = evals.find((x) => x.round === round)
          return (
            <li key={round} className="row min-h-16">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-[16px] font-medium">
                  {t('evaluationRound', { n: round })}
                  {e && counted.has(round) && <span className="chip bg-emerald-50 text-emerald-700">{t('evalCounts')}</span>}
                </p>
                <p className="text-[12px] text-slate-500">
                  {e ? `${t('enteredBy', { name: names.get(e.created_by) ?? '—' })}${e.updated_at ? ` · ${fmtDate(e.updated_at)}` : ''}` : t('evalNotScored')}
                </p>
              </div>
              <span className="shrink-0 tabular-nums" dir="ltr">
                <span className={`text-[18px] font-bold ${e ? (counted.has(round) ? 'text-slate-900' : 'text-slate-400 line-through decoration-1') : 'text-slate-300'}`}>{e ? e.score : '—'}</span>
                <span className="ms-1 text-[13px] text-slate-500">/ {max}</span>
              </span>
            </li>
          )
        })}
      </ul>
      <div className="mt-4 flex items-baseline justify-between px-1">
        <span className="text-[15px] font-medium">{t('evalCounts')}</span>
        <span className="text-[22px] font-bold tabular-nums text-brand-700" dir="ltr">{bestOf(evals.map((e) => e.score), EVAL_COUNTED)}</span>
      </div>
    </Modal>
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
