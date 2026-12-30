import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useT } from '../i18n'
import { useAuth } from '../lib/auth'
import {
  useAttendance, useChildren, useCurrentSeason, useLeaderboard, useMeetings, usePatrols, useProfileNames, useSections,
} from '../lib/queries'
import { attendancePct } from '../lib/scoring'
import type { Child } from '../lib/types'
import { Loading } from '../components/ui'
import { CalendarIcon, ChevronIcon, PlusIcon } from '../components/icons'
import { Avatar } from './Children'
import { NewMeetingModal, today } from './Meetings'

const LOW_ATTENDANCE = 60
const MIN_MEETINGS = 3

/** Days until the next birthday (0 = today) and the age the scout turns. */
function nextBirthday(birthdate: string, from: Date) {
  const [y, m, d] = birthdate.split('-').map(Number)
  if (!y || !m || !d) return null
  const start = new Date(from.getFullYear(), from.getMonth(), from.getDate())
  let next = new Date(start.getFullYear(), m - 1, d)
  if (next < start) next = new Date(start.getFullYear() + 1, m - 1, d)
  return { days: Math.round((next.getTime() - start.getTime()) / 86_400_000), age: next.getFullYear() - y, date: next }
}

export default function Dashboard() {
  const { t, pick, lang } = useT()
  const { profile } = useAuth()
  const [creating, setCreating] = useState(false)

  const { data: season } = useCurrentSeason()
  const seasonId = season?.id
  const { data: sections } = useSections()
  const { data: patrols } = usePatrols()
  const { data: children, isLoading: loadingChildren } = useChildren()
  const { data: meetings } = useMeetings(seasonId)
  const { data: board } = useLeaderboard(seasonId)
  const { data: attendance } = useAttendance(seasonId, null, null, null)
  const names = useProfileNames()

  const now = new Date()
  const todayIso = today()
  const locale = lang === 'ar' ? 'ar-LB' : 'en-GB'
  const hour = now.getHours()
  const firstName = profile?.full_name?.split(' ')[0] ?? ''
  const greeting = t(hour < 12 ? 'greetingMorning' : hour < 18 ? 'greetingAfternoon' : 'greetingEvening', { name: firstName })

  const active = useMemo(() => (children ?? []).filter((c) => c.active), [children])
  const childById = useMemo(() => new Map((children ?? []).map((c) => [c.id, c])), [children])
  const sectionName = (id: string) => pick(sections?.find((s) => s.id === id))
  const patrolName = new Map((patrols ?? []).map((p) => [p.id, p.name]))

  const todays = (meetings ?? []).filter((m) => m.date === todayIso)

  // Average of each active scout's attendance %, for scouts who had at least one meeting.
  const avgAttendance = useMemo(() => {
    const pcts = (attendance ?? [])
      .filter((a) => childById.get(a.child_id)?.active)
      .map((a) => attendancePct(a.held, a.attended))
      .filter((p): p is number => p !== null)
    return pcts.length ? Math.round(pcts.reduce((s, p) => s + p, 0) / pcts.length) : null
  }, [attendance, childById])

  const pointsGiven = (board ?? []).reduce((s, r) => s + r.total, 0)

  const lowAttendance = useMemo(() => (attendance ?? [])
    .map((a) => ({ child: childById.get(a.child_id), pct: attendancePct(a.held, a.attended), ...a }))
    .filter((r): r is typeof r & { child: Child; pct: number } =>
      Boolean(r.child?.active) && r.held >= MIN_MEETINGS && r.pct !== null && r.pct < LOW_ATTENDANCE)
    .sort((a, b) => a.pct - b.pct)
    .slice(0, 6), [attendance, childById])

  const birthdays = useMemo(() => active
    .map((c) => ({ child: c, next: c.birthdate ? nextBirthday(c.birthdate, now) : null }))
    .filter((r): r is { child: Child; next: NonNullable<ReturnType<typeof nextBirthday>> } => Boolean(r.next && r.next.days <= 6))
    .sort((a, b) => a.next.days - b.next.days),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [active, todayIso])

  const dayLabel = (days: number, date: Date) =>
    days === 0 ? t('birthdayToday') : days === 1 ? t('birthdayTomorrow') : date.toLocaleDateString(locale, { weekday: 'long' })

  if (loadingChildren || !season) return <Loading rows={6} />

  return (
    <>
      {/* Greeting: the page's large title */}
      <header className="mb-5">
        <h1 className="text-[34px] font-bold leading-[1.1] tracking-[-0.03em]">{greeting}</h1>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px] text-slate-500">
          <span>{now.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' })}</span>
          <span aria-hidden>·</span>
          <span>{season.name}</span>
        </p>
      </header>

      {/* Today: the one primary action */}
      <section className="mb-6" aria-labelledby="today-h">
        <h2 id="today-h" className="group-title">{t('today')}</h2>
        <div className="card overflow-hidden">
          {todays.length === 0 ? (
            <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="text-[17px] font-semibold">{t('noMeetingToday')}</p>
                <p className="mt-0.5 text-[15px] text-slate-500">{t('noMeetingTodayHint')}</p>
              </div>
              <button className="btn btn-primary shrink-0" onClick={() => setCreating(true)}><PlusIcon size={18} />{t('startMeeting')}</button>
            </div>
          ) : (
            <>
              <ul className="list stagger">
                {todays.map((m) => (
                  <li key={m.id}>
                    <Link to={`/meetings/${m.id}`} className="row">
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-brand-600 text-on-accent"><CalendarIcon size={20} /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[17px] font-semibold">{sectionName(m.section_id)}{m.title && <span className="font-normal text-slate-500"> · {m.title}</span>}</span>
                        <span className="block truncate text-[13px] text-slate-500">{names.get(m.created_by)}</span>
                      </span>
                      <span className="hidden text-[15px] font-medium text-brand-700 sm:inline">{t('openSheet')}</span>
                      <ChevronIcon size={16} className="shrink-0 text-slate-400 rtl:-scale-x-100" />
                    </Link>
                  </li>
                ))}
              </ul>
              <button className="row w-full justify-center border-t text-[15px] font-semibold text-brand-700" style={{ borderColor: 'var(--hairline)' }}
                onClick={() => setCreating(true)}><PlusIcon size={18} />{t('startMeeting')}</button>
            </>
          )}
        </div>
      </section>

      {/* Season at a glance: one surface, four figures */}
      <section className="mb-6" aria-label={season.name}>
        <dl className="card grid grid-cols-2 overflow-hidden lg:grid-cols-4">
          <Figure label={t('statScouts')} value={active.length}
            detail={(sections ?? []).map((s) => `${pick(s)} ${active.filter((c) => c.section_id === s.id).length}`).join(' · ')} />
          <Figure label={t('statMeetings')} value={meetings?.length ?? '—'} />
          <Figure label={t('statAttendance')} value={avgAttendance === null ? '—' : `${avgAttendance}%`} />
          <Figure label={t('statPoints')} value={pointsGiven.toLocaleString(locale)} />
        </dl>
      </section>

      <div className="grid grid-cols-1 gap-x-6 lg:grid-cols-2 lg:items-start">
        {/* Needs attention */}
        {lowAttendance.length > 0 && (
          <Group title={t('lowAttendance')} hint={t('lowAttendanceHint')}>
            <ul className="list stagger">
              {lowAttendance.map((r) => (
                <li key={r.child_id}>
                  <Link to={`/children/${r.child_id}`} className="row">
                    <Avatar child={r.child} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[16px] font-medium">{r.child.full_name}</span>
                      <span className="block truncate text-[13px] text-slate-500">
                        {sectionName(r.child.section_id)}{r.child.patrol_id && ` · ${patrolName.get(r.child.patrol_id) ?? ''}`}
                      </span>
                    </span>
                    <span className="text-end">
                      <span className="block text-[16px] font-semibold tabular-nums text-red-600">{r.pct}%</span>
                      <span className="block text-[12px] text-slate-500" dir="ltr">{r.attended} / {r.held}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Group>
        )}

        {/* Birthdays: only when there are any this week */}
        {birthdays.length > 0 && (
          <Group title={t('birthdays')}>
            <ul className="list stagger">
              {birthdays.map(({ child, next }) => (
                <li key={child.id}>
                  <Link to={`/children/${child.id}`} className="row">
                    <Avatar child={child} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[16px] font-medium">{child.full_name}</span>
                      <span className="block truncate text-[13px] text-slate-500">{sectionName(child.section_id)} · {t('turnsAge', { n: next.age })}</span>
                    </span>
                    <span className={`chip ${next.days === 0 ? 'bg-brand-600 text-on-accent' : 'bg-slate-100 text-slate-600'}`}>{dayLabel(next.days, next.date)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Group>
        )}
      </div>

      {creating && sections && <NewMeetingModal defaultSection={sections[0]?.id} onClose={() => setCreating(false)} />}
    </>
  )
}

/** One figure in the season summary. Dividers come from the grid gap showing the hairline colour. */
function Figure({ label, value, detail }: { label: string; value: ReactNode; detail?: string }) {
  return (
    <div className="min-w-0 border-b border-e px-4 py-3.5 [&:nth-child(2n)]:border-e-0 lg:[&:nth-child(2n)]:border-e lg:last:border-e-0 [&:nth-last-child(-n+2)]:border-b-0 lg:border-b-0"
      style={{ borderColor: 'var(--hairline)' }}>
      <dt className="text-[13px] text-slate-500">{label}</dt>
      <dd className="mt-0.5 text-[26px] font-semibold leading-tight tracking-tight tabular-nums">{value}</dd>
      {detail && <p className="truncate text-[12px] text-slate-500">{detail}</p>}
    </div>
  )
}

/** A titled inset-grouped block: small caption above, one white surface below. */
function Group({ title, hint, action, children }: { title: string; hint?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="mb-6 min-w-0">
      <div className="mb-1.5 flex items-baseline justify-between gap-3 px-4">
        <h2 className="min-w-0 truncate text-[13px] font-medium text-slate-500">{title}</h2>
        {action}
      </div>
      <div className="card overflow-hidden">{children}</div>
      {hint && <p className="mt-1.5 px-4 text-[12px] text-slate-500">{hint}</p>}
    </section>
  )
}
