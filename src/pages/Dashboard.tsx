import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useT } from '../i18n'
import { useAuth } from '../lib/auth'
import {
  useAttendance, useChildren, useCurrentSeason, useDefaultSectionId, useLeaderboard, useMeetings, usePatrols, useProfileNames, useSections,
} from '../lib/queries'
import { attendancePct } from '../lib/scoring'
import type { Child } from '../lib/types'
import { Loading, SectionTabs } from '../components/ui'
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
  const { t, pick, lang, fmtDate } = useT()
  const { profile } = useAuth()
  const [creating, setCreating] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)

  const { data: season } = useCurrentSeason()
  const seasonId = season?.id
  const { data: sections } = useSections()
  const { data: patrols } = usePatrols()
  const { data: children, isLoading: loadingChildren } = useChildren()
  const { data: meetings } = useMeetings(seasonId)
  const { data: board } = useLeaderboard(seasonId)
  const { data: attendance } = useAttendance(seasonId, null, null, null)
  const names = useProfileNames()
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
  const patrolName = new Map((patrols ?? []).map((p) => [p.id, p.name]))
  const groupName = pick(sections?.find((s) => s.id === groupId))

  const groupMeetings = useMemo(() => (meetings ?? []).filter((m) => m.section_id === groupId)
    .sort((a, b) => b.date.localeCompare(a.date)), [meetings, groupId])
  const todays = groupMeetings.filter((m) => m.date === todayIso)
  const recent = groupMeetings.filter((m) => m.date !== todayIso).slice(0, 3)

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

  return (
    <>
      <header className="mb-4">
        <h1 className="text-[32px] leading-[1.1] font-bold tracking-[-0.03em] sm:text-[36px]">{greeting}</h1>
        <p className="mt-1.5 text-[15px] text-slate-500">
          {now.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' })} · {season.name}
        </p>
      </header>

      {sections && sections.length > 1 && <div className="mb-5"><SectionTabs sections={sections} value={groupId} onChange={setPicked} /></div>}

      <div className="lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-start lg:gap-x-6">
        {/* Left: what to do now */}
        <div className="min-w-0">
          <section className="mb-6" aria-labelledby="today-h">
            <h2 id="today-h" className="group-title">{t('today')}</h2>
            {todays.length === 0 ? (
              <div className="card p-5">
                <p className="text-[19px] font-semibold tracking-tight">{t('noMeetingToday')}</p>
                <p className="mt-1 mb-4 text-[15px] text-slate-500">{t('noMeetingTodayHint')}</p>
                <button className="btn btn-primary w-full sm:w-auto" onClick={() => setCreating(true)}><PlusIcon size={18} />{t('startMeeting')}</button>
              </div>
            ) : (
              <div className="space-y-2.5">
                {todays.map((m) => (
                  <Link key={m.id} to={`/meetings/${m.id}`} className="pressable flex items-center gap-3.5 rounded-[18px] bg-brand-600 p-4 text-on-accent">
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white/15"><CalendarIcon size={22} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[18px] font-semibold tracking-tight">{groupName}{m.title && ` · ${m.title}`}</span>
                      <span className="block truncate text-[13px] opacity-80">{names.get(m.created_by)}</span>
                    </span>
                    <span className="inline-flex items-center gap-1 text-[15px] font-semibold">{t('openSheet')}<ChevronIcon size={16} className="rtl:-scale-x-100" /></span>
                  </Link>
                ))}
                <button className="btn btn-ghost w-full text-brand-700" onClick={() => setCreating(true)}><PlusIcon size={16} />{t('startMeeting')}</button>
              </div>
            )}
          </section>

          {recent.length > 0 && (
            <Group title={t('recentMeetings')} action={<Link to="/meetings" className="text-[13px] font-medium text-brand-700">{t('seeAll')}</Link>}>
              <ul className="list">
                {recent.map((m) => (
                  <li key={m.id}>
                    <Link to={`/meetings/${m.id}`} className="row min-h-14">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[16px] font-medium">{fmtDate(m.date)}{m.title && <span className="font-normal text-slate-500"> · {m.title}</span>}</span>
                        <span className="block truncate text-[13px] text-slate-500">{names.get(m.created_by)}</span>
                      </span>
                      <ChevronIcon size={16} className="shrink-0 text-slate-400 rtl:-scale-x-100" />
                    </Link>
                  </li>
                ))}
              </ul>
            </Group>
          )}
        </div>

        {/* Right: the group at a glance, then what needs attention */}
        <div className="min-w-0">
          <section className="mb-6" aria-label={groupName}>
            <h2 className="group-title">{groupName}</h2>
            <dl className="card grid grid-cols-3 overflow-hidden">
              <Figure label={t('statScouts')} value={inGroup.length} />
              <Figure label={t('statAttendance')} value={avgAttendance === null ? '—' : `${avgAttendance}%`} />
              <Figure label={t('statPoints')} value={pointsGiven.toLocaleString(locale)} last />
            </dl>
          </section>

          {lowAttendance.length > 0 && (
            <Group title={t('lowAttendance')} hint={t('lowAttendanceHint')}>
              <ul className="list">
                {lowAttendance.map((r) => (
                  <li key={r.child_id}>
                    <Link to={`/children/${r.child_id}`} className="row">
                      <Avatar child={r.child} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[16px] font-medium">{r.child.full_name}</span>
                        <span className="block truncate text-[13px] text-slate-500">{r.child.patrol_id ? patrolName.get(r.child.patrol_id) : groupName}</span>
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

          {birthdays.length > 0 && (
            <Group title={t('birthdays')}>
              <ul className="list">
                {birthdays.map(({ child, next }) => (
                  <li key={child.id}>
                    <Link to={`/children/${child.id}`} className="row">
                      <Avatar child={child} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[16px] font-medium">{child.full_name}</span>
                        <span className="block truncate text-[13px] text-slate-500">{t('turnsAge', { n: next.age })}</span>
                      </span>
                      <span className={`chip ${next.days === 0 ? 'bg-brand-600 text-on-accent' : 'bg-slate-100 text-slate-600'}`}>{dayLabel(next.days, next.date)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Group>
          )}
        </div>
      </div>

      {creating && sections && <NewMeetingModal defaultSection={groupId} onClose={() => setCreating(false)} />}
    </>
  )
}

/** One figure in the group summary; hairline dividers between figures. */
function Figure({ label, value, last = false }: { label: string; value: ReactNode; last?: boolean }) {
  return (
    <div className={`min-w-0 px-3.5 py-3.5 ${last ? '' : 'border-e'}`} style={{ borderColor: 'var(--hairline)' }}>
      <dd className="text-[24px] leading-tight font-semibold tracking-tight tabular-nums">{value}</dd>
      <dt className="mt-0.5 text-[12px] leading-snug text-slate-500">{label}</dt>
    </div>
  )
}

/** A titled block: small caption above, one white surface below. */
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
