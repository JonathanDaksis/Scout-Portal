import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useT } from '../i18n'
import { useAuth } from '../lib/auth'
import {
  useAttendance, useChildren, useCurrentSeason, useLeaderboard, useMeetings, usePatrols, useProfileNames, useSections,
} from '../lib/queries'
import { attendancePct, rankRows } from '../lib/scoring'
import type { Child } from '../lib/types'
import { Loading } from '../components/ui'
import {
  AlertIcon, CakeIcon, CalendarIcon, ChartIcon, ChevronIcon, PlusIcon, TrophyIcon, UsersIcon,
} from '../components/icons'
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
  const { t, pick, fmtDate, lang } = useT()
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
  const recent = [...(meetings ?? [])].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5)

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
      {/* Greeting */}
      <div className="mb-6">
        <h1 className="text-[28px] font-bold leading-tight tracking-tight sm:text-[32px]">{greeting}</h1>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-slate-500">
          <span>{now.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' })}</span>
          <span className="chip bg-brand-50 text-brand-700">{season.name}</span>
        </p>
      </div>

      {/* Today */}
      <section className="card mb-5 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-3">
          <h2 className="flex items-center gap-2 text-lg font-semibold"><CalendarIcon size={20} className="text-brand-700" />{t('today')}</h2>
          <button className="btn btn-primary" onClick={() => setCreating(true)}><PlusIcon size={16} />{t('startMeeting')}</button>
        </div>
        {todays.length === 0 ? (
          <div className="px-5 pb-5">
            <p className="font-medium">{t('noMeetingToday')}</p>
            <p className="text-sm text-slate-500">{t('noMeetingTodayHint')}</p>
          </div>
        ) : (
          <ul className="stagger divide-y divide-black/[0.05] border-t border-black/[0.05]">
            {todays.map((m) => (
              <li key={m.id}>
                <Link to={`/meetings/${m.id}`} className="flex items-center gap-3 px-5 py-3.5 transition-colors hover:bg-black/[0.02]">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{sectionName(m.section_id)}{m.title && <span className="font-normal text-slate-500"> · {m.title}</span>}</p>
                    <p className="text-sm text-slate-500">{names.get(m.created_by)}</p>
                  </div>
                  <span className="text-sm font-semibold text-brand-700">{t('openSheet')}</span>
                  <ChevronIcon size={18} className="text-slate-300 rtl:-scale-x-100" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Stats */}
      <div className="stagger mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon={<UsersIcon size={20} />} label={t('statScouts')} value={active.length}
          detail={(sections ?? []).map((s) => `${pick(s)} ${active.filter((c) => c.section_id === s.id).length}`).join(' · ')} />
        <Stat icon={<CalendarIcon size={20} />} label={t('statMeetings')} value={meetings?.length ?? '—'} />
        <Stat icon={<ChartIcon size={20} />} label={t('statAttendance')} value={avgAttendance === null ? '—' : `${avgAttendance}%`} />
        <Stat icon={<TrophyIcon size={20} />} label={t('statPoints')} value={pointsGiven.toLocaleString(locale)} />
      </div>

      <div className="mb-5 grid gap-5 lg:grid-cols-2">
        {/* Top scouts per section */}
        <Panel title={t('topScouts')} icon={<TrophyIcon size={18} />} action={<Link to="/leaderboard" className="text-sm font-medium text-brand-700">{t('fullLeaderboard')}</Link>}>
          <div className="grid gap-4 sm:grid-cols-2">
            {(sections ?? []).map((s) => {
              const top = rankRows((board ?? []).filter((r) => r.active && r.section_id === s.id)).slice(0, 3)
              return (
                <div key={s.id}>
                  <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{pick(s)}</p>
                  {top.length === 0 ? <p className="text-sm text-slate-400">—</p> : (
                    <ol className="stagger space-y-1">
                      {top.map((r) => (
                        <li key={r.child_id}>
                          <Link to={`/children/${r.child_id}`} className="pressable -mx-2 flex items-center gap-2.5 rounded-xl px-2 py-1.5 hover:bg-black/[0.03]">
                            <span className={`inline-flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-on-accent ${
                              r.rank === 1 ? 'bg-amber-400' : r.rank === 2 ? 'bg-slate-400' : 'bg-orange-400'}`}>{r.rank}</span>
                            <span className="min-w-0 flex-1 truncate text-sm font-medium">{r.full_name}</span>
                            <span className="text-sm font-bold tabular-nums" dir="ltr">{r.total}</span>
                          </Link>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              )
            })}
          </div>
        </Panel>

        {/* Recent meetings */}
        <Panel title={t('recentMeetings')} icon={<CalendarIcon size={18} />} action={<Link to="/meetings" className="text-sm font-medium text-brand-700">{t('seeAll')}</Link>}>
          {recent.length === 0 ? <p className="text-sm text-slate-400">{t('noResults')}</p> : (
            <ul className="stagger -mx-2 space-y-0.5">
              {recent.map((m) => (
                <li key={m.id}>
                  <Link to={`/meetings/${m.id}`} className="pressable flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-black/[0.03]">
                    <span className="flex size-9 shrink-0 flex-col items-center justify-center rounded-lg bg-brand-50 text-brand-700 leading-none">
                      <span className="text-[13px] font-bold">{new Date(m.date + 'T12:00').getDate()}</span>
                      <span className="text-[9px] font-semibold uppercase">{new Date(m.date + 'T12:00').toLocaleDateString(locale, { month: 'short' })}</span>
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{sectionName(m.section_id)}{m.title && <span className="font-normal text-slate-500"> · {m.title}</span>}</p>
                      <p className="truncate text-xs text-slate-500">{fmtDate(m.date)} · {names.get(m.created_by)}</p>
                    </div>
                    <ChevronIcon size={16} className="text-slate-300 rtl:-scale-x-100" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Low attendance */}
        <Panel title={t('lowAttendance')} icon={<AlertIcon size={18} />} subtitle={t('lowAttendanceHint')}>
          {lowAttendance.length === 0 ? <p className="text-sm text-slate-500">{t('allAttending')}</p> : (
            <ul className="stagger -mx-2 space-y-0.5">
              {lowAttendance.map((r) => (
                <li key={r.child_id}>
                  <Link to={`/children/${r.child_id}`} className="pressable flex items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-black/[0.03]">
                    <Avatar child={r.child} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{r.child.full_name}</p>
                      <p className="truncate text-xs text-slate-500">
                        {sectionName(r.child.section_id)}{r.child.patrol_id && ` · ${patrolName.get(r.child.patrol_id) ?? ''}`}
                      </p>
                    </div>
                    <div className="w-20 text-end">
                      <p className="text-sm font-bold tabular-nums text-red-600">{r.pct}%</p>
                      <p className="text-[11px] text-slate-400" dir="ltr">{r.attended} / {r.held}</p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        {/* Birthdays */}
        <Panel title={t('birthdays')} icon={<CakeIcon size={18} />}>
          {birthdays.length === 0 ? <p className="text-sm text-slate-500">{t('noBirthdays')}</p> : (
            <ul className="stagger -mx-2 space-y-0.5">
              {birthdays.map(({ child, next }) => (
                <li key={child.id}>
                  <Link to={`/children/${child.id}`} className="pressable flex items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-black/[0.03]">
                    <Avatar child={child} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{child.full_name}</p>
                      <p className="truncate text-xs text-slate-500">{sectionName(child.section_id)} · {t('turnsAge', { n: next.age })}</p>
                    </div>
                    <span className={`chip ${next.days === 0 ? 'bg-brand-600 text-on-accent' : 'bg-slate-100 text-slate-600'}`}>
                      {next.days === 0 && '🎉 '}{dayLabel(next.days, next.date)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {creating && sections && <NewMeetingModal defaultSection={sections[0]?.id} onClose={() => setCreating(false)} />}
    </>
  )
}

function Stat({ icon, label, value, detail }: { icon: ReactNode; label: string; value: ReactNode; detail?: string }) {
  return (
    <div className="card p-4">
      <span className="mb-3 flex size-9 items-center justify-center rounded-xl bg-brand-50 text-brand-700">{icon}</span>
      <p className="text-[26px] font-bold leading-none tracking-tight tabular-nums">{value}</p>
      <p className="mt-1.5 text-sm text-slate-500">{label}</p>
      {detail && <p className="mt-0.5 truncate text-xs text-slate-400">{detail}</p>}
    </div>
  )
}

function Panel({ title, subtitle, icon, action, children }: {
  title: string; subtitle?: string; icon: ReactNode; action?: ReactNode; children: ReactNode
}) {
  return (
    <section className="card p-5">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-semibold"><span className="text-brand-700">{icon}</span>{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}
