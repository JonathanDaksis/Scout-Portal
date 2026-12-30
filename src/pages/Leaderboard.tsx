import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useT } from '../i18n'
import { useCategories, useDefaultSectionId, useLeaderboard, usePatrols, useRatingAvgs, useSections } from '../lib/queries'
import { rankRows } from '../lib/scoring'
import { Empty, Loading, PageHeader, SectionTabs, StarRating } from '../components/ui'
import { PastSeasonNotice, SeasonSelect } from '../components/SeasonSelect'

export default function Leaderboard() {
  const { t, pick } = useT()
  const [seasonId, setSeasonId] = useState<string>()
  const [sectionId, setSectionId] = useState<string | null>(null)
  const [search, setSearch] = useState('')

  const { data: sections } = useSections()
  const { data: patrols } = usePatrols()
  const { data: categories } = useCategories()
  const { data: rows, isLoading } = useLeaderboard(seasonId)
  const { data: avgs } = useRatingAvgs(seasonId)

  const defaultSection = useDefaultSectionId()
  const activeSection = sectionId ?? defaultSection
  const patrolName = new Map((patrols ?? []).map((p) => [p.id, p.name]))
  const hasPatrols = (patrols?.length ?? 0) > 0
  const activeCats = (categories ?? []).filter((c) => c.active)
  const avgMap = new Map((avgs ?? []).map((a) => [`${a.child_id}:${a.category_id}`, a.avg_stars]))

  const ranked = useMemo(() => {
    const list = (rows ?? []).filter((r) => r.active && r.section_id === activeSection)
    return rankRows(list)
  }, [rows, activeSection])
  const q = search.trim().toLowerCase()
  const visible = q ? ranked.filter((r) => r.full_name.toLowerCase().includes(q)) : ranked

  const medal = (rank: number) => rank <= 3
    ? <span className={`inline-flex size-7 items-center justify-center rounded-full text-xs font-bold text-on-accent ${rank === 1 ? 'bg-amber-400' : rank === 2 ? 'bg-slate-400' : 'bg-orange-400'}`}>{rank}</span>
    : rank

  return (
    <>
      <PageHeader title={t('leaderboardTitle')}>
        <SeasonSelect value={seasonId} onChange={setSeasonId} />
      </PageHeader>
      <PastSeasonNotice seasonId={seasonId} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        {sections && <SectionTabs sections={sections} value={activeSection} onChange={setSectionId} />}
        <input type="search" className="input order-first basis-full sm:order-none sm:basis-auto sm:max-w-xs" placeholder={t('search')} value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      {isLoading || !seasonId ? <Loading /> : visible.length === 0 ? <Empty /> : (
        <div className="card overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th className="w-12 text-center">{t('rank')}</th>
                <th>{t('name')}</th>
                {hasPatrols && <th className="hidden sm:table-cell">{t('patrol')}</th>}
                {activeCats.map((c) => <th key={c.id} className="hidden lg:table-cell">{pick(c)}</th>)}
                <th className="text-end">{t('total')}</th>
              </tr>
            </thead>
            <tbody key={activeSection ?? ''} className="stagger">
              {visible.map((r) => (
                <tr key={r.child_id} className="hover:bg-black/[0.02]">
                  <td className="text-center font-semibold text-slate-500">{medal(r.rank)}</td>
                  <td>
                    <Link to={`/children/${r.child_id}`} className="font-medium hover:text-brand-700 hover:underline">{r.full_name}</Link>
                  </td>
                  {hasPatrols && <td className="hidden text-slate-500 sm:table-cell">{r.patrol_id ? patrolName.get(r.patrol_id) : ''}</td>}
                  {activeCats.map((c) => {
                    const avg = avgMap.get(`${r.child_id}:${c.id}`)
                    return (
                      <td key={c.id} className="hidden lg:table-cell">
                        {avg ? <span className="inline-flex items-center gap-1.5"><StarRating value={avg} size="sm" /><span className="text-xs text-slate-500">{avg.toFixed(1)}</span></span> : <span className="text-slate-300">—</span>}
                      </td>
                    )
                  })}
                  <td className="text-end text-base font-bold tabular-nums" dir="ltr">{r.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
