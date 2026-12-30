import { Link, useSearchParams } from 'react-router-dom'
import { useT } from '../i18n'
import type { DictKey } from '../i18n/en'
import { useAuth } from '../lib/auth'
import { useChildren, useCurrentSeason, useDefaultSectionId, useLeaderboard, usePatrols, useSections } from '../lib/queries'
import { ageFrom, gradeLabel } from '../lib/grades'
import type { Child } from '../lib/types'
import { Empty, HERO_BTN, Hero, HeroSearch, HeroStat, HeroSwitch, Loading } from '../components/ui'

type SortKey = 'name' | 'grade' | 'age' | 'points'

export default function Children() {
  const { t, pick, lang } = useT()
  const { isAdmin } = useAuth()
  // Filters live in the URL so the list keeps its filters when you come back from a scout page.
  const [params, setParams] = useSearchParams()
  const defaultSection = useDefaultSectionId()
  const sectionParam = params.get('section')   // 'all' = every group, otherwise a section id
  const sectionId = sectionParam === 'all' ? null : sectionParam ?? defaultSection
  const patrolId = params.get('patrol') ?? ''
  const gender = params.get('gender') ?? ''
  const grade = params.get('grade') ?? ''
  const search = params.get('q') ?? ''
  const sort = (params.get('sort') as SortKey) || 'name'
  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value); else next.delete(key)
    setParams(next, { replace: true })
  }

  const { data: sections } = useSections()
  const { data: patrols } = usePatrols()
  const { data: children, isLoading } = useChildren()
  const { data: season } = useCurrentSeason()
  const { data: board } = useLeaderboard(season?.id)

  const totals = new Map((board ?? []).map((r) => [r.child_id, r.total]))
  const sectionName = new Map((sections ?? []).map((s) => [s.id, pick(s)]))
  const patrolName = new Map((patrols ?? []).map((p) => [p.id, p.name]))
  const patrolOptions = (patrols ?? []).filter((p) => !sectionId || p.section_id === sectionId)

  const active = (children ?? []).filter((c) => c.active)
  const gradeOptions = [...new Set(active.filter((c) => !sectionId || c.section_id === sectionId)
    .map((c) => c.grade_level).filter((g): g is number => g != null))].sort((a, b) => a - b)

  const list = (() => {
    const q = search.trim().toLowerCase()
    const matches = (c: Child) => !q || [c.full_name, c.full_name_ar, c.phone, c.school, c.email]
      .some((v) => v?.toLowerCase().includes(q))
    const rows = active.filter((c) =>
      (!sectionId || c.section_id === sectionId) &&
      (!patrolId || (patrolId === 'none' ? !c.patrol_id : c.patrol_id === patrolId)) &&
      (!gender || c.gender === gender) &&
      (!grade || String(c.grade_level) === grade) &&
      matches(c))
    const byName = (a: Child, b: Child) => a.full_name.localeCompare(b.full_name)
    const num = (v: number | null | undefined) => v ?? -1
    return rows.sort((a, b) => {
      if (sort === 'grade') return num(a.grade_level) - num(b.grade_level) || byName(a, b)
      if (sort === 'age') return num(ageFrom(a.birthdate)) - num(ageFrom(b.birthdate)) || byName(a, b)
      if (sort === 'points') return (totals.get(b.id) ?? 0) - (totals.get(a.id) ?? 0) || byName(a, b)
      return byName(a, b)
    })
  })()

  const filtersOn = Boolean(patrolId || gender || grade || search)
  const sortHeader = (key: SortKey, label: DictKey, cls = '') => (
    <th className={cls}>
      <button className={`inline-flex items-center gap-1 hover:text-slate-800 ${sort === key ? 'text-brand-700' : ''}`}
        onClick={() => set('sort', key === 'name' ? null : key)}>
        {t(label)}{sort === key && <span aria-hidden>↓</span>}
      </button>
    </th>
  )

  return (
    <>
      <Hero title={t('childrenTitle')}
        switcher={sections && <HeroSwitch sections={sections} value={sectionId} allowAll
          onChange={(id) => { const next = new URLSearchParams(params); next.set('section', id ?? 'all'); next.delete('patrol'); next.delete('grade'); setParams(next, { replace: true }) }} />}
        action={isAdmin ? <Link to="/admin?tab=children" className={HERO_BTN}>{t('addChild')}</Link> : undefined}>
        <HeroSearch value={search} onChange={(v) => set('q', v)} placeholder={t('searchScouts')} />
        <dl className="mt-5 grid grid-cols-2 gap-3">
          <HeroStat label={t('statScouts')} value={list.length} />
          <HeroStat label={t('statPoints')} value={list.reduce((sum, c) => sum + (totals.get(c.id) ?? 0), 0).toLocaleString(lang === 'ar' ? 'ar-LB' : 'en-GB')} />
        </dl>
      </Hero>

      <div className="mb-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <select className="input min-h-10 w-auto py-2 text-[15px]" value={grade} onChange={(e) => set('grade', e.target.value)} aria-label={t('grade')}>
            <option value="">{t('allGrades')}</option>
            {gradeOptions.map((g) => <option key={g} value={g}>{gradeLabel(g, lang)}</option>)}
          </select>
          <select className="input min-h-10 w-auto py-2 text-[15px]" value={gender} onChange={(e) => set('gender', e.target.value)} aria-label={t('gender')}>
            <option value="">{t('allGenders')}</option>
            <option value="male">{t('male')}</option>
            <option value="female">{t('female')}</option>
          </select>
          {(patrols?.length ?? 0) > 0 && (
            <select className="input min-h-10 w-auto py-2 text-[15px]" value={patrolId} onChange={(e) => set('patrol', e.target.value)} aria-label={t('patrol')}>
              <option value="">{t('allPatrols')}</option>
              <option value="none">{t('noPatrol')}</option>
              {patrolOptions.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          )}
          {filtersOn && (
            <button className="btn btn-soft" onClick={() => setParams({ section: sectionId ?? 'all' }, { replace: true })}>
              {t('clearFilters')}
            </button>
          )}
        </div>
      </div>

      {isLoading ? <Loading /> : list.length === 0 ? <Empty /> : (
        <div className="card overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                {sortHeader('name', 'name')}
                {!sectionId && <th className="hidden sm:table-cell">{t('section')}</th>}
                {sortHeader('grade', 'grade', 'hidden sm:table-cell')}
                {sortHeader('age', 'age', 'hidden md:table-cell')}
                <th className="hidden lg:table-cell">{t('phone')}</th>
                {sortHeader('points', 'points', 'text-end')}
              </tr>
            </thead>
            <tbody className="stagger">
              {list.map((c) => {
                const age = ageFrom(c.birthdate)
                return (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td>
                      <Link to={`/children/${c.id}`} className="flex items-center gap-3">
                        <Avatar child={c} />
                        <span className="min-w-0">
                          <span className="block font-medium hover:text-brand-700">{c.full_name}</span>
                          <span className="block text-xs text-slate-500">
                            {c.patrol_id ? patrolName.get(c.patrol_id) : ''}
                            {c.patrol_id && c.grade ? ' · ' : ''}
                            <span className="sm:hidden">{c.grade}</span>
                          </span>
                        </span>
                      </Link>
                    </td>
                    {!sectionId && <td className="hidden text-slate-600 sm:table-cell">{sectionName.get(c.section_id)}</td>}
                    <td className="hidden text-slate-600 sm:table-cell">{c.grade ?? '—'}</td>
                    <td className="hidden tabular-nums text-slate-600 md:table-cell">{age ?? '—'}</td>
                    <td className="hidden lg:table-cell" dir="ltr">
                      {c.phone ? <a href={`tel:${c.phone}`} className="text-slate-600 hover:underline">{c.phone}</a> : '—'}
                    </td>
                    <td className="text-end text-base font-bold tabular-nums text-brand-700" dir="ltr">{totals.get(c.id) ?? 0}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

/** Initials in a colored circle (pink/blue by gender, grey if unknown). */
export function Avatar({ child, size = 'sm' }: { child: Child; size?: 'sm' | 'lg' }) {
  const initials = child.full_name.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase()
  const color = child.gender === 'female' ? 'bg-rose-100 text-rose-700' : child.gender === 'male' ? 'bg-sky-100 text-sky-700' : 'bg-slate-100 text-slate-600'
  const dims = size === 'lg' ? 'size-16 text-xl' : 'size-9 text-sm'
  return <span className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold ${color} ${dims}`} aria-hidden>{initials}</span>
}
