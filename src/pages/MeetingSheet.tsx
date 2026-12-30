import { useMemo, useRef, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { useT } from '../i18n'
import { useAuth } from '../lib/auth'
import { api } from '../lib/api'
import {
  invalidateScores, keys, useChildren, useMeeting, useMeetingEntries, useParameters, usePatrols, useProfileNames, useSections,
} from '../lib/queries'
import { formatPoints } from '../lib/scoring'
import type { ScoreEntry } from '../lib/types'
import { Empty, Field, Loading, Modal, PointsBadge } from '../components/ui'
import { confirmDialog } from '../components/confirm'
import { PointsInput } from '../components/PointsInput'
import { toast, toastError } from '../components/toast'
import { BackIcon, CheckIcon, LockIcon, PlusIcon, SearchIcon, XIcon } from '../components/icons'

/** A column on the sheet: either a permanent parameter or this meeting's weekly one. */
interface Column {
  key: string           // 'p:<id>' or 'w:<id>'
  id: string
  weekly: boolean
  label: string
  points: number
  createdBy?: string
}

const cellKey = (childId: string, colKey: string) => `${childId}|${colKey}`
const entryColKey = (e: ScoreEntry) =>
  e.kind === 'parameter' ? `p:${e.parameter_id}` : e.kind === 'meeting_parameter' ? `w:${e.meeting_parameter_id}` : null

export default function MeetingSheet() {
  const { id = '' } = useParams()
  const { t, pick, fmtDate } = useT()
  const { profile, isAdmin } = useAuth()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const names = useProfileNames()

  const { data: meetingData, isLoading } = useMeeting(id)
  const { data: entries } = useMeetingEntries(id)
  const { data: children } = useChildren()
  const { data: parameters } = useParameters()
  const { data: patrols } = usePatrols()
  const { data: sections } = useSections()

  const [search, setSearch] = useState('')
  const [pending, setPending] = useState<Set<string>>(new Set())
  const [addingWeekly, setAddingWeekly] = useState(false)
  const [focusId, setFocusId] = useState<string | null>(null)   // phone: the scout being ticked
  const [jump, setJump] = useState('')   // phone: scout search
  const inflight = useRef(0)
  const swipe = useRef<{ x: number; y: number } | null>(null)

  const meeting = meetingData?.meeting
  const entriesKey = [...keys.entries, 'meeting', id]

  const columns: Column[] = useMemo(() => [
    ...(parameters ?? []).filter((p) => p.active).map((p) => ({
      key: `p:${p.id}`, id: p.id, weekly: false, label: pick(p), points: p.points })),
    ...(meetingData?.weekly ?? []).map((w) => ({
      key: `w:${w.id}`, id: w.id, weekly: true, label: w.name, points: w.points, createdBy: w.created_by })),
  ], [parameters, meetingData?.weekly, pick])

  const cells = useMemo(() => {
    const map = new Map<string, ScoreEntry>()
    for (const e of entries ?? []) {
      const col = entryColKey(e)
      if (col) map.set(cellKey(e.child_id, col), e)
    }
    return map
  }, [entries])

  const allKids = useMemo(() => (children ?? []).filter((c) => c.active && c.section_id === meeting?.section_id),
    [children, meeting?.section_id])
  const kids = useMemo(() => {
    const q = search.trim().toLowerCase()
    return allKids.filter((c) => !q || c.full_name.toLowerCase().includes(q))
  }, [allKids, search])

  const patrolName = new Map((patrols ?? []).map((p) => [p.id, p.name]))
  const focusIdx = Math.max(0, allKids.findIndex((c) => c.id === focusId))
  const focusKid = allKids[focusIdx]
  const canChange = (createdBy: string) => isAdmin || createdBy === profile?.id
  const childName = (childId: string) => children?.find((c) => c.id === childId)?.full_name ?? ''

  if (isLoading) return <Loading />
  if (!meeting) return <Empty text={t('meetingNotFound')} />

  const setCache = (fn: (list: ScoreEntry[]) => ScoreEntry[]) => {
    qc.setQueryData<ScoreEntry[]>(entriesKey, (old) => fn(old ?? []))
    invalidateScores(qc)
  }

  /** Writes straight to the cache without refetching (a refetch mid-request would flip the switch back). */
  const patchCache = (fn: (list: ScoreEntry[]) => ScoreEntry[]) => {
    qc.cancelQueries({ queryKey: entriesKey })
    qc.setQueryData<ScoreEntry[]>(entriesKey, (old) => fn(old ?? []))
  }

  const tickRow = (childId: string, col: Column): Partial<ScoreEntry> => ({
    child_id: childId,
    meeting_id: id,
    kind: col.weekly ? 'meeting_parameter' : 'parameter',
    [col.weekly ? 'meeting_parameter_id' : 'parameter_id']: col.id,
  })

  /** Optimistic: the switch flips and the totals update at once; the request runs behind it and is rolled back on failure. */
  const toggle = async (childId: string, col: Column) => {
    const k = cellKey(childId, col.key)
    if (pending.has(k)) return
    const existing = cells.get(k)
    if (existing && !canChange(existing.created_by)) {
      return toast(t('tickedBy', { name: names.get(existing.created_by) ?? '' }), 'error')
    }
    setPending((s) => new Set(s).add(k))
    inflight.current++
    const done = () => {
      setPending((s) => { const n = new Set(s); n.delete(k); return n })
      // Refresh from the server only when nothing is still in flight, so a refetch can't overwrite a tick that isn't saved yet.
      if (--inflight.current === 0) invalidateScores(qc)
    }
    if (existing) {
      patchCache((list) => list.filter((e) => e.id !== existing.id))
      toast(t('toastUnticked', { param: col.label, name: childName(childId) }), 'info', { id: 'tick' })
      try {
        await api.del(`/entries/${existing.id}`)
      } catch (err) {
        patchCache((list) => [...list, existing])
        toastError(err)
      } finally { done() }
      return
    }
    const now = new Date().toISOString()
    const temp = {
      ...tickRow(childId, col), id: `tmp-${k}`, season_id: meeting.season_id, category_id: null, stars: null,
      points: col.points, reason: null, created_by: profile?.id ?? '', created_at: now, updated_at: now,
    } as ScoreEntry
    patchCache((list) => [...list, temp])
    toast(t('toastTicked', { param: col.label, name: childName(childId) }), 'ok', { id: 'tick' })
    try {
      const created = await api.post<ScoreEntry>('/entries', tickRow(childId, col))
      patchCache((list) => list.map((e) => (e.id === temp.id ? created : e)))
    } catch (err) {
      patchCache((list) => list.filter((e) => e.id !== temp.id))
      toastError(err)
    } finally { done() }
  }

  const tickAll = async (col: Column) => {
    const missing = kids.filter((c) => !cells.has(cellKey(c.id, col.key)))
    if (!missing.length) return toast(t('toastAllTicked'), 'info', { id: 'tick' })
    if (!(await confirmDialog({ title: col.label, message: t('tickAllConfirm', { name: col.label }), confirmLabel: t('tickAll'), danger: false }))) return
    try {
      const created = await api.post<ScoreEntry[]>('/entries', missing.map((c) => tickRow(c.id, col)))
      setCache((list) => [...list, ...created])
      toast(t('toastTickedAll', { param: col.label, n: created.length }), 'ok', { id: 'tick' })
    } catch (err) {
      toastError(err)
      qc.invalidateQueries({ queryKey: entriesKey })
    }
  }

  const deleteWeekly = async (col: Column) => {
    if (!(await confirmDialog({ title: col.label, message: t('confirmDelete') }))) return
    try {
      await api.del(`/weekly/${col.id}`)
      qc.invalidateQueries({ queryKey: keys.meeting(id) })
      setCache((list) => list.filter((e) => e.meeting_parameter_id !== col.id))
      toast(t('toastWeeklyRemoved'), 'info')
    } catch (err) { toastError(err) }
  }

  const deleteMeeting = async () => {
    if (!(await confirmDialog({ title: t('deleteMeetingTitle'), message: t('deleteMeetingConfirm') }))) return
    try {
      await api.del(`/meetings/${id}`)
      qc.invalidateQueries({ queryKey: keys.meetings })
      invalidateScores(qc)
      navigate('/meetings')
      toast(t('toastMeetingDeleted'), 'info')
    } catch (err) { toastError(err) }
  }

  /** Everything this scout earned in this meeting (the entries list is already limited to it). */
  const childTotal = (childId: string) =>
    (entries ?? []).reduce((sum, e) => (e.child_id === childId ? sum + e.points : sum), 0)

  const renderCell = (childId: string, col: Column) => {
    const k = cellKey(childId, col.key)
    const entry = cells.get(k)
    const locked = entry && !canChange(entry.created_by)
    return (
      <button type="button" onClick={() => toggle(childId, col)} 
        title={entry ? t('tickedBy', { name: names.get(entry.created_by) ?? '' }) : undefined}
        aria-pressed={Boolean(entry)} aria-label={col.label}
        className={`pressable flex size-10 items-center justify-center rounded-xl transition-[background-color,box-shadow,opacity] duration-200 ${
          entry
            ? locked ? 'bg-brand-100 text-brand-700' : 'bg-brand-600 text-on-accent shadow-sm shadow-brand-700/30'
            : 'bg-white shadow-[inset_0_0_0_1.5px_var(--hairline-strong)] hover:shadow-[inset_0_0_0_1.5px_var(--hairline-hover)]'
        }`}>
        {entry && <span key={entry.id} className="check-pop">{locked ? <LockIcon size={16} /> : <CheckIcon size={20} />}</span>}
      </button>
    )
  }

  const renderColHeader = (col: Column) => (
    <div className="flex flex-col items-center gap-1">
      <span className={`text-center text-xs font-semibold normal-case tracking-normal ${col.weekly ? 'text-violet-700' : 'text-slate-700'}`}>{col.label}</span>
      <span className="text-[11px] font-normal text-slate-500" dir="ltr">{formatPoints(col.points)}</span>
      <div className="flex gap-1">
        <button className="pressable rounded-md px-1.5 py-0.5 text-[11px] font-medium normal-case tracking-normal text-brand-700 hover:bg-brand-50" onClick={() => tickAll(col)}>{t('tickAll')}</button>
        {col.weekly && col.createdBy && canChange(col.createdBy) && (
          <button className="pressable rounded-md px-1 py-0.5 text-red-600 hover:bg-red-50" onClick={() => deleteWeekly(col)} aria-label={t('delete')}><XIcon size={12} /></button>
        )}
      </div>
    </div>
  )

  return (
    <>
      <div className="mb-4 hidden md:block">
        <button onClick={() => navigate('/meetings')} className="pressable -ms-1 inline-flex min-h-9 items-center gap-0.5 text-[17px] text-brand-700"><BackIcon size={20} className="rtl:-scale-x-100" />{t('meetingsTitle')}</button>
        <div className="mt-1 flex flex-wrap items-end justify-between gap-x-3 gap-y-3">
          <div className="min-w-0">
            <h1 className="text-[34px] font-bold leading-[1.1] tracking-[-0.03em]">{fmtDate(meeting.date)}</h1>
            <p className="mt-1 text-[15px] text-slate-500">
              {pick(sections?.find((s) => s.id === meeting.section_id))}
              {meeting.title && ` · ${meeting.title}`} · {names.get(meeting.created_by)}
            </p>
          </div>
          <button className="btn btn-outline" onClick={() => setAddingWeekly(true)}><PlusIcon size={16} />{t('addWeeklyParam')}</button>
        </div>
      </div>

      <div className="mb-3 hidden md:block">
        <div className="relative max-w-xs">
          <SearchIcon size={18} className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input type="search" className="input ps-10" placeholder={t('search')} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      {!entries ? <Loading /> : allKids.length === 0 ? <Empty text={t('noChildrenInSection')} /> : (
        <>
          {/* Desktop / tablet: grid */}
          <div className="card hidden max-h-[75vh] overflow-auto md:block">
            <table className="table">
              <thead className="sticky top-0 z-10 bg-white">
                <tr>
                  <th className="sticky start-0 bg-white">{t('name')}</th>
                  {columns.map((col) => <th key={col.key} className="text-center align-top">{renderColHeader(col)}</th>)}
                  <th className="text-end align-top">{t('meetingTotal')}</th>
                </tr>
              </thead>
              <tbody className="stagger">
                {kids.map((c) => (
                  <tr key={c.id} className="hover:bg-black/[0.02]">
                    <td className="sticky start-0 bg-white">
                      <p className="font-medium">{c.full_name}</p>
                      {c.patrol_id && <p className="text-xs text-slate-500">{patrolName.get(c.patrol_id)}</p>}
                    </td>
                    {columns.map((col) => <td key={col.key}><div className="flex justify-center">{renderCell(c.id, col)}</div></td>)}
                    <td className="text-end"><PointsBadge points={childTotal(c.id)} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Phone: one scout at a time. Search on top, the scout's name as the title, parameters as tiles. */}
          {focusKid && (() => {
            const go = (d: number) => {
              const n = allKids[focusIdx + d]
              if (n) setFocusId(n.id)
            }
            const rtl = document.documentElement.dir === 'rtl'
            const q = jump.trim().toLowerCase()
            const results = q ? allKids.filter((c) => c.full_name.toLowerCase().includes(q)).slice(0, 6) : []
            const shortName = focusKid.full_name.split(/\s+/).slice(0, 2).join(' ')
            return (
              <div className="md:hidden"
                onTouchStart={(e) => { swipe.current = { x: e.touches[0].clientX, y: e.touches[0].clientY } }}
                onTouchEnd={(e) => {
                  const st = swipe.current
                  swipe.current = null
                  if (!st) return
                  const dx = e.changedTouches[0].clientX - st.x
                  const dy = e.changedTouches[0].clientY - st.y
                  if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.6) go((dx < 0) !== rtl ? 1 : -1)
                }}>
                <button onClick={() => navigate('/meetings')} className="pressable -ms-1 mb-2 inline-flex min-h-9 items-center gap-0.5 text-[17px] text-brand-700">
                  <BackIcon size={20} className="rtl:-scale-x-100" />{t('meetingsTitle')}
                </button>

                <div className="relative">
                  <SearchIcon size={18} className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input type="search" className="input ps-10" placeholder={t('searchScouts')} value={jump} onChange={(e) => setJump(e.target.value)} aria-label={t('searchScouts')} />
                </div>
                {q && (
                  <ul className="card list mt-2 overflow-hidden">
                    {results.length === 0 ? <li className="px-4 py-3 text-[15px] text-slate-500">{t('noResults')}</li> : results.map((c) => (
                      <li key={c.id}>
                        <button type="button" className="row w-full text-start" onClick={() => { setFocusId(c.id); setJump('') }}>
                          <span className="min-w-0 flex-1 truncate text-[16px] font-medium">{c.full_name}</span>
                          <PointsBadge points={childTotal(c.id)} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                <div key={focusKid.id} className="page-enter">
                  <div className="mt-5 mb-4 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h1 className="text-[32px] font-bold leading-[1.1] tracking-[-0.03em]">{shortName}</h1>
                      <p className="mt-1 text-[13px] text-slate-500">
                        {fmtDate(meeting.date)}{meeting.title && ` · ${meeting.title}`} · <span dir="ltr">{focusIdx + 1} / {allKids.length}</span>
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <PointsBadge points={childTotal(focusKid.id)} />
                      <span className="text-[11px] text-slate-500">{t('meetingTotal')}</span>
                    </div>
                  </div>

                  <ul className="card list overflow-hidden">
                    {columns.map((col) => {
                      const k = cellKey(focusKid.id, col.key)
                      const entry = cells.get(k)
                      const locked = entry && !canChange(entry.created_by)
                      const tone = col.points < 0 ? 'red' : col.points > 0 ? 'green' : 'brand'
                      const fill = tone === 'red' ? 'bg-[#d70015]' : tone === 'green' ? 'bg-[#248a3d]' : 'bg-brand-600'
                      const text = tone === 'red' ? 'text-red-600' : tone === 'green' ? 'text-emerald-600' : 'text-slate-500'
                      return (
                        <li key={col.key}>
                          <button type="button" role="checkbox" aria-checked={Boolean(entry)} onClick={() => toggle(focusKid.id, col)}
                            className="row min-h-14 w-full text-start">
                            <span className="min-w-0 flex-1">
                              <span className={`block truncate text-[17px] ${col.weekly ? 'text-violet-700' : ''}`}>{col.label}</span>
                              {locked && <span className="flex items-center gap-1 text-[12px] text-slate-500"><LockIcon size={12} />{names.get(entry.created_by)}</span>}
                            </span>
                            <span className={`text-[15px] font-semibold tabular-nums transition-colors duration-200 ${entry ? text : 'text-slate-500'}`} dir="ltr">{formatPoints(col.points)}</span>
                            <span className={`flex size-7 shrink-0 items-center justify-center rounded-full text-[#fff] transition-[background-color,box-shadow] duration-200 ${
                              entry ? `${fill} ${locked ? 'opacity-60' : ''}` : 'shadow-[inset_0_0_0_2px_var(--hairline-strong)]'}`}>
                              {entry && <span key={entry.id} className="check-pop">{locked ? <LockIcon size={14} /> : <CheckIcon size={17} />}</span>}
                            </span>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3">
                  <button className="btn btn-outline" onClick={() => go(-1)} disabled={focusIdx === 0}>
                    <BackIcon size={18} className="rtl:-scale-x-100" />{t('previous')}
                  </button>
                  <button className="btn btn-primary" onClick={() => go(1)} disabled={focusIdx === allKids.length - 1}>
                    {t('next')}<BackIcon size={18} className="-scale-x-100 rtl:scale-x-100" />
                  </button>
                </div>
                <button className="btn btn-ghost mt-3 w-full text-brand-700" onClick={() => setAddingWeekly(true)}><PlusIcon size={16} />{t('addWeeklyParam')}</button>
              </div>
            )
          })()}
        </>
      )}

      {isAdmin && (
        <div className="mt-8 flex justify-center">
          <button className="btn btn-danger" onClick={deleteMeeting}>{t('deleteMeeting')}</button>
        </div>
      )}

      {addingWeekly && <WeeklyParamModal meetingId={id} onClose={() => setAddingWeekly(false)} />}
    </>
  )
}

function WeeklyParamModal({ meetingId, onClose }: { meetingId: string; onClose: () => void }) {
  const { t } = useT()
  const qc = useQueryClient()
  const [name, setName] = useState('')
  const [points, setPoints] = useState(5)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!points) return toast(t('invalidPoints'), 'warning')
    setBusy(true)
    try {
      await api.post(`/meetings/${meetingId}/weekly`, { name: name.trim(), points })
      qc.invalidateQueries({ queryKey: keys.meeting(meetingId) })
      toast(t('toastWeeklyAdded', { name: name.trim() }))
      onClose()
    } catch (err) { toastError(err); setBusy(false) }
  }

  return (
    <Modal title={t('addWeeklyParam')} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-slate-500">{t('weeklyParamHint')}</p>
        <Field label={t('weeklyParamName')}>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
        </Field>
        <Field label={t('points')}><PointsInput value={points} onChange={setPoints} /></Field>
        <button className="btn btn-primary w-full" disabled={busy}>{t('add')}</button>
      </form>
    </Modal>
  )
}
