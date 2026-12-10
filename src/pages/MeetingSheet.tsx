import { useMemo, useState, type FormEvent } from 'react'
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
import { PointsInput } from '../components/PointsInput'
import { toast, toastError } from '../components/toast'
import { BackIcon, CheckIcon, LockIcon, PlusIcon, XIcon } from '../components/icons'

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

  const kids = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (children ?? [])
      .filter((c) => c.active && c.section_id === meeting?.section_id)
      .filter((c) => !q || c.full_name.toLowerCase().includes(q))
  }, [children, meeting?.section_id, search])

  const patrolName = new Map((patrols ?? []).map((p) => [p.id, p.name]))
  const canChange = (createdBy: string) => isAdmin || createdBy === profile?.id
  const childName = (childId: string) => children?.find((c) => c.id === childId)?.full_name ?? ''

  if (isLoading) return <Loading />
  if (!meeting) return <Empty text={t('meetingNotFound')} />

  const setCache = (fn: (list: ScoreEntry[]) => ScoreEntry[]) => {
    qc.setQueryData<ScoreEntry[]>(entriesKey, (old) => fn(old ?? []))
    invalidateScores(qc)
  }

  const tickRow = (childId: string, col: Column): Partial<ScoreEntry> => ({
    child_id: childId,
    meeting_id: id,
    kind: col.weekly ? 'meeting_parameter' : 'parameter',
    [col.weekly ? 'meeting_parameter_id' : 'parameter_id']: col.id,
  })

  const toggle = async (childId: string, col: Column) => {
    const k = cellKey(childId, col.key)
    if (pending.has(k)) return
    const existing = cells.get(k)
    if (existing && !canChange(existing.created_by)) {
      return toast(t('tickedBy', { name: names.get(existing.created_by) ?? '' }), 'error')
    }
    setPending((s) => new Set(s).add(k))
    try {
      if (existing) {
        await api.del(`/entries/${existing.id}`)
        setCache((list) => list.filter((e) => e.id !== existing.id))
        toast(t('toastUnticked', { param: col.label, name: childName(childId) }), 'info', { id: 'tick' })
      } else {
        const created = await api.post<ScoreEntry>('/entries', tickRow(childId, col))
        setCache((list) => [...list, created])
        toast(t('toastTicked', { param: col.label, name: childName(childId) }), 'ok', { id: 'tick' })
      }
    } catch (err) {
      toastError(err)
      qc.invalidateQueries({ queryKey: entriesKey })
    } finally {
      setPending((s) => { const n = new Set(s); n.delete(k); return n })
    }
  }

  const tickAll = async (col: Column) => {
    const missing = kids.filter((c) => !cells.has(cellKey(c.id, col.key)))
    if (!missing.length) return toast(t('toastAllTicked'), 'info', { id: 'tick' })
    if (!confirm(t('tickAllConfirm', { name: col.label }))) return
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
    if (!confirm(t('confirmDelete'))) return
    try {
      await api.del(`/weekly/${col.id}`)
      qc.invalidateQueries({ queryKey: keys.meeting(id) })
      setCache((list) => list.filter((e) => e.meeting_parameter_id !== col.id))
      toast(t('toastWeeklyRemoved'), 'info')
    } catch (err) { toastError(err) }
  }

  const deleteMeeting = async () => {
    if (!confirm(t('deleteMeetingConfirm'))) return
    try {
      await api.del(`/meetings/${id}`)
      qc.invalidateQueries({ queryKey: keys.meetings })
      invalidateScores(qc)
      navigate('/meetings')
      toast(t('toastMeetingDeleted'), 'info')
    } catch (err) { toastError(err) }
  }

  const childTotal = (childId: string) =>
    columns.reduce((sum, col) => sum + (cells.get(cellKey(childId, col.key))?.points ?? 0), 0)

  const renderCell = (childId: string, col: Column) => {
    const k = cellKey(childId, col.key)
    const entry = cells.get(k)
    const locked = entry && !canChange(entry.created_by)
    return (
      <button type="button" onClick={() => toggle(childId, col)} disabled={pending.has(k)}
        title={entry ? t('tickedBy', { name: names.get(entry.created_by) ?? '' }) : undefined}
        aria-pressed={Boolean(entry)} aria-label={col.label}
        className={`pressable flex size-10 items-center justify-center rounded-xl transition-[background-color,box-shadow,opacity] duration-200 ${
          entry
            ? locked ? 'bg-brand-100 text-brand-700' : 'bg-brand-600 text-on-accent shadow-sm shadow-brand-700/30'
            : 'bg-white shadow-[inset_0_0_0_1.5px_var(--hairline-strong)] hover:shadow-[inset_0_0_0_1.5px_var(--hairline-hover)]'
        } ${pending.has(k) ? 'opacity-60' : ''}`}>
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
      <div className="mb-4">
        <button onClick={() => navigate('/meetings')} className="pressable -ms-1 inline-flex items-center gap-0.5 text-sm font-medium text-brand-700"><BackIcon size={18} className="rtl:-scale-x-100" />{t('meetingsTitle')}</button>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-[28px] font-bold leading-tight tracking-tight">{fmtDate(meeting.date)}</h1>
            <p className="text-slate-500">
              {pick(sections?.find((s) => s.id === meeting.section_id))}
              {meeting.title && ` · ${meeting.title}`} · {names.get(meeting.created_by)}
            </p>
          </div>
          <div className="flex gap-2">
            <button className="btn btn-outline" onClick={() => setAddingWeekly(true)}><PlusIcon size={16} />{t('addWeeklyParam')}</button>
            {canChange(meeting.created_by) && <button className="btn btn-danger" onClick={deleteMeeting}>{t('deleteMeeting')}</button>}
          </div>
        </div>
      </div>

      <input type="search" className="input mb-4 max-w-xs" placeholder={t('search')} value={search} onChange={(e) => setSearch(e.target.value)} />

      {!entries ? <Loading /> : kids.length === 0 ? <Empty text={search ? undefined : t('noChildrenInSection')} /> : (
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

          {/* Phone: one card per child */}
          <div className="stagger space-y-2 md:hidden">
            <div className="flex gap-2 overflow-x-auto pb-1">
              {columns.map((col) => (
                <button key={col.key} className="btn btn-outline shrink-0 py-1 text-xs" onClick={() => tickAll(col)}>
                  {t('tickAll')}: {col.label}
                </button>
              ))}
            </div>
            {kids.map((c) => (
              <div key={c.id} className="card p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{c.full_name}</p>
                    {c.patrol_id && <p className="text-xs text-slate-500">{patrolName.get(c.patrol_id)}</p>}
                  </div>
                  <PointsBadge points={childTotal(c.id)} />
                </div>
                <div className="flex flex-wrap gap-2">
                  {columns.map((col) => {
                    const k = cellKey(c.id, col.key)
                    const entry = cells.get(k)
                    const locked = entry && !canChange(entry.created_by)
                    return (
                      <button key={col.key} type="button" onClick={() => toggle(c.id, col)} disabled={pending.has(k)}
                        aria-pressed={Boolean(entry)}
                        className={`pressable inline-flex items-center gap-1 rounded-full px-3.5 py-2 text-sm font-medium transition-[background-color,color,box-shadow,opacity] duration-200 ${
                          entry
                            ? locked ? 'bg-brand-100 text-brand-700' : 'bg-brand-600 text-on-accent shadow-sm shadow-brand-700/30'
                            : col.weekly ? 'bg-white text-violet-700 shadow-[inset_0_0_0_1px_rgb(139_92_246/0.45)]' : 'bg-white text-slate-700 shadow-[inset_0_0_0_1px_var(--hairline-strong)]'
                        } ${pending.has(k) ? 'opacity-60' : ''}`}>
                        {entry && <span key={entry.id} className="check-pop">{locked ? <LockIcon size={14} /> : <CheckIcon size={15} />}</span>}
                        {col.label}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        </>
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
