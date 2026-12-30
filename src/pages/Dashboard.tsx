import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useT } from '../i18n'
import { useAuth } from '../lib/auth'
import {
  useAttendance, useChildren, useCurrentSeason, useDefaultSectionId, useLeaderboard, useMeetings, useSections,
} from '../lib/queries'
import { attendancePct } from '../lib/scoring'
import type { Child } from '../lib/types'
import { Loading } from '../components/ui'
import { CakeIcon, CheckIcon, ChevronIcon, PlusIcon } from '../components/icons'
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

/** Monday of the week a YYYY-MM-DD date falls in, as YYYY-MM-DD. */
function weekStart(iso: string) {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  dt.setDate(dt.getDate() - ((dt.getDay() + 6) % 7))
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
}

/** Weeks in a row (ending this week, or last week if this week has none yet) with at least one meeting. */
function weeklyStreak(dates: string[], todayIso: string) {
  const weeks = new Set(dates.map(weekStart))
  const [y, m, d] = weekStart(todayIso).split('-').map(Number)
  const cursor = new Date(y, m - 1, d)
  const key = () => `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`
  if (!weeks.has(key())) cursor.setDate(cursor.getDate() - 7)   // this week isn't over: don't break the streak yet
  let n = 0
  while (weeks.has(key())) { n++; cursor.setDate(cursor.getDate() - 7) }
  return n
}

export default function Dashboard() {
  const { t, pick, lang } = useT()
  const { profile } = useAuth()
  const [creating, setCreating] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)

  const { data: season } = useCurrentSeason()
  const seasonId = season?.id
  const { data: sections } = useSections()
  const { data: children, isLoading: loadingChildren } = useChildren()
  const { data: meetings } = useMeetings(seasonId)
  const { data: board } = useLeaderboard(seasonId)
  const { data: attendance } = useAttendance(seasonId, null, null, null)
  const defaultSection = useDefaultSectionId()
  const groupId = picked ?? defaultSection   // everything below is about this group

  const now = new Date()
  const todayIso = today()
  const locale = lang === 'ar' ? 'ar-LB' : 'en-GB'
  const hour = now.getHours()
  // Morning 5–12, afternoon 12–17, evening 17–21, night otherwise.
  const greetingKey = hour >= 5 && hour < 12 ? 'greetingMorning' : hour >= 12 && hour < 17 ? 'greetingAfternoon' : hour >= 17 && hour < 21 ? 'greetingEvening' : 'greetingNight'
  // The nickname if the admin set one, otherwise the leader's first name.
  const who = profile?.nickname?.trim() || profile?.full_name?.trim().split(/\s+/)[0] || ''
  const greeting = t(greetingKey, { name: who })

  const inGroup = useMemo(() => (children ?? []).filter((c) => c.active && c.section_id === groupId), [children, groupId])
  const childById = useMemo(() => new Map((children ?? []).map((c) => [c.id, c])), [children])
  const groupName = pick(sections?.find((s) => s.id === groupId))

  const groupMeetings = useMemo(() => (meetings ?? []).filter((m) => m.section_id === groupId)
    .sort((a, b) => b.date.localeCompare(a.date)), [meetings, groupId])
  const todays = groupMeetings.filter((m) => m.date === todayIso)
  const streak = weeklyStreak(groupMeetings.map((m) => m.date), todayIso)

  const avgAttendance = useMemo(() => {
    const pcts = (attendance ?? [])
      .filter((a) => { const c = childById.get(a.child_id); return c?.active && c.section_id === groupId })
      .map((a) => attendancePct(a.held, a.attended))
      .filter((p): p is number => p !== null)
    return pcts.length ? Math.round(pcts.reduce((s, p) => s + p, 0) / pcts.length) : null
  }, [attendance, childById, groupId])

  const pointsGiven = (board ?? []).filter((r) => r.section_id === groupId).reduce((s, r) => s + r.total, 0)

  const lowAttendance = useMemo(() => (attendance ?? [])
    .map((a) => ({ child: childById.get(a.child_id), pct: attendancePct(a.held, a.attended), ...a }))
    .filter((r): r is typeof r & { child: Child; pct: number } =>
      Boolean(r.child?.active) && r.child?.section_id === groupId && r.held >= MIN_MEETINGS && r.pct !== null && r.pct < LOW_ATTENDANCE)
    .sort((a, b) => a.pct - b.pct)
    .slice(0, 5), [attendance, childById, groupId])

  const birthdays = useMemo(() => inGroup
    .map((c) => ({ child: c, next: c.birthdate ? nextBirthday(c.birthdate, now) : null }))
    .filter((r): r is { child: Child; next: NonNullable<ReturnType<typeof nextBirthday>> } => Boolean(r.next && r.next.days <= 6))
    .sort((a, b) => a.next.days - b.next.days),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [inGroup, todayIso])

  const dayLabel = (days: number, date: Date) =>
    days === 0 ? t('birthdayToday') : days === 1 ? t('birthdayTomorrow') : date.toLocaleDateString(locale, { weekday: 'long' })

  if (loadingChildren || !season || !groupId) return <Loading rows={6} />

  const attBar = avgAttendance === null ? 'bg-[#ffffff66]' : avgAttendance >= 75 ? 'bg-[#6ee7a0]' : avgAttendance >= 60 ? 'bg-[#fcd34d]' : 'bg-[#fca5a5]'

  return (
    <>
      {/* Hero: greeting, today's meeting and the group's numbers in one coloured block */}
      <section className="relative mb-6 overflow-hidden rounded-[28px] p-5 text-[#fff] sm:p-7"
        style={{ background: 'radial-gradient(120% 90% at 100% 0%, #a3434a 0%, rgba(163,67,74,0) 55%), linear-gradient(145deg, #7a2a30 0%, #3d1115 100%)' }}>
        {sections && sections.length > 1 && (
          <div role="tablist" aria-label={t('section')} className="mb-5 inline-flex rounded-full bg-[#ffffff26] p-1">
            {sections.map((sec) => (
              <button key={sec.id} role="tab" aria-selected={sec.id === groupId} onClick={() => setPicked(sec.id)}
                className={`pressable min-h-8 rounded-full px-4 text-[14px] font-semibold transition-colors duration-200 ${sec.id === groupId ? 'bg-[#fff] text-[#5a1a1f]' : 'text-[#ffffffd9]'}`}>
                {pick(sec)}
              </button>
            ))}
          </div>
        )}

        <h1 className="text-[32px] leading-[1.08] font-bold tracking-[-0.03em] sm:text-[40px]">{greeting}</h1>
        <p className="mt-1 text-[15px] text-[#ffffffbf]">{now.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' })} · {season.name}</p>

        <div className="mt-5 rounded-[20px] bg-black/20 p-4 backdrop-blur-sm">
          {todays.length === 0 ? (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="text-[18px] font-semibold tracking-tight">{t('noMeetingToday')}</p>
                <p className="text-[14px] text-[#ffffffbf]">{t('noMeetingTodayHint')}</p>
              </div>
              <button className="pressable inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#fff] px-5 text-[15px] font-semibold text-[#5a1a1f]" onClick={() => setCreating(true)}>
                <PlusIcon size={18} />{t('startMeeting')}
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {todays.map((m) => (
                <div key={m.id} className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] text-[#ffffffbf]">{t('today')}</p>
                    <p className="truncate text-[18px] font-semibold tracking-tight">{groupName}{m.title && ` · ${m.title}`}</p>
                  </div>
                  <Link to={`/meetings/${m.id}`} className="pressable inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl bg-[#fff] px-4 text-[15px] font-semibold text-[#5a1a1f]">
                    {t('openSheet')}<ChevronIcon size={16} className="rtl:-scale-x-100" />
                  </Link>
                </div>
              ))}
              <button className="text-[14px] font-medium text-[#ffffffcc] underline-offset-4 hover:underline" onClick={() => setCreating(true)}>+ {t('startMeeting')}</button>
            </div>
          )}
        </div>

        <dl className="mt-5 grid grid-cols-3 gap-3">
          <Stat label={t('statScouts')} value={inGroup.length} />
          <Stat label={t('statPoints')} value={pointsGiven.toLocaleString(locale)} />
          <Stat label={t('meetingStreak')} value={streak} unit={t('weeksUnit')} />
        </dl>

        <div className="mt-4">
          <div className="mb-1.5 flex items-baseline justify-between text-[13px] text-[#ffffffcc]">
            <span>{t('statAttendance')}</span>
            <span className="text-[15px] font-semibold text-[#fff] tabular-nums">{avgAttendance === null ? '—' : `${avgAttendance}%`}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-[#ffffff33]" role="progressbar" aria-valuenow={avgAttendance ?? 0} aria-valuemin={0} aria-valuemax={100} aria-label={t('statAttendance')}>
            <div className={`h-full rounded-full transition-[width] duration-700 ease-[var(--ease-out)] ${attBar}`} style={{ width: `${avgAttendance ?? 0}%` }} />
          </div>
        </div>
      </section>

      <div className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-6">
        {/* Needs attention: attendance shown as bars */}
        <section className="mb-6 min-w-0">
          <h2 className="group-title">{t('lowAttendance')}</h2>
          {lowAttendance.length === 0 ? (
            <div className="card flex items-center gap-3 p-4">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700"><CheckIcon size={18} /></span>
              <p className="text-[15px] text-slate-600">{t('allAttending')}</p>
            </div>
          ) : (
            <ul className="card list overflow-hidden">
              {lowAttendance.map((r) => (
                <li key={r.child_id}>
                  <Link to={`/children/${r.child_id}`} className="row min-h-16">
                    <Avatar child={r.child} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-[16px] font-medium">{r.child.full_name}</span>
                        <span className="shrink-0 text-[15px] font-semibold tabular-nums text-red-600">{r.pct}%</span>
                      </span>
                      <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-slate-200"><span className="block h-full rounded-full bg-red-500" style={{ width: `${r.pct}%` }} /></span>
                      <span className="mt-1 block text-[12px] text-slate-500" dir="ltr">{r.attended} / {r.held}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-1.5 px-4 text-[12px] text-slate-500">{t('lowAttendanceHint')}</p>
        </section>

        {/* Birthdays: pills, not another list */}
        {birthdays.length > 0 && (
          <section className="mb-6 min-w-0">
            <h2 className="group-title">{t('birthdays')}</h2>
            <ul className="flex flex-wrap gap-2">
              {birthdays.map(({ child, next }) => (
                <li key={child.id}>
                  <Link to={`/children/${child.id}`}
                    className={`pressable flex min-h-11 items-center gap-2 rounded-full py-1.5 ps-3 pe-4 text-[15px] ${next.days === 0 ? 'bg-brand-600 text-on-accent' : 'bg-white text-slate-900'}`}>
                    <CakeIcon size={18} className={next.days === 0 ? '' : 'text-brand-700'} />
                    <span className="font-medium">{child.full_name.split(/\s+/)[0]}</span>
                    <span className={`text-[13px] ${next.days === 0 ? 'opacity-85' : 'text-slate-500'}`}>{dayLabel(next.days, next.date)} · {next.age}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {creating && sections && <NewMeetingModal defaultSection={groupId} onClose={() => setCreating(false)} />}
    </>
  )
}

/** A big number on the coloured hero. */
function Stat({ label, value, unit }: { label: string; value: ReactNode; unit?: string }) {
  return (
    <div className="min-w-0">
      <dd className="text-[28px] leading-none font-bold tracking-tight tabular-nums">{value}{unit && <span className="ms-1 text-[13px] font-medium text-[#ffffffbf]">{unit}</span>}</dd>
      <dt className="mt-1 text-[12px] leading-snug text-[#ffffffbf]">{label}</dt>
    </div>
  )
}
