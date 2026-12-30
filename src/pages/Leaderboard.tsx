import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useT } from '../i18n'
import { useCategories, useDefaultSectionId, useLeaderboard, usePatrols, useRatingAvgs, useSections } from '../lib/queries'
import { rankRows } from '../lib/scoring'
import { Empty, Hero, HeroSwitch, Loading, StarRating } from '../components/ui'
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
  const filtered = q ? ranked.filter((r) => r.full_name.toLowerCase().includes(q)) : ranked
  // The podium shows the top 3, so the list below starts at 4th place (unless searching).
  const podium = ranked.slice(0, 3)
  const visible = !q && ranked.length > 3 ? ranked.slice(3) : filtered

  const medal = (rank: number) => rank <= 3
    ? <span className={`inline-flex size-7 items-center justify-center rounded-full text-xs font-bold text-on-accent ${rank === 1 ? 'bg-amber-400' : rank === 2 ? 'bg-slate-400' : 'bg-orange-400'}`}>{rank}</span>
    : rank

  return (
    <>
      <Hero title={t('leaderboardTitle')}
        switcher={sections && <HeroSwitch sections={sections} value={activeSection} onChange={setSectionId} />}>
        {podium.length > 0 && (
          <ol className="mx-auto mt-6 grid max-w-md grid-cols-3 items-end gap-2 sm:gap-4" aria-label={t('leaderboardTitle')}>
            {[podium[1], podium[0], podium[2]].map((r, i) => r ? (
              <li key={r.child_id} className="min-w-0">
                <Link to={`/children/${r.child_id}`} className="pressable block text-center">
                  <span className={`mx-auto flex size-11 items-center justify-center rounded-full text-[17px] font-bold text-[#3d1115] ${r.rank === 1 ? 'bg-[#fbbf24]' : r.rank === 2 ? 'bg-[#e2e8f0]' : 'bg-[#fb923c]'}`}>{r.rank}</span>
                  <span className="mt-2 line-clamp-2 break-words text-[13px] leading-tight font-semibold">{r.full_name.split(/\s+/).slice(0, 2).join(' ')}</span>
                  <span className="block text-[22px] leading-tight font-bold tabular-nums" dir="ltr">{r.total}</span>
                </Link>
                <span aria-hidden className={`mt-2 block rounded-t-xl bg-[#ffffff26] ${i === 1 ? 'h-14' : i === 0 ? 'h-9' : 'h-6'}`} />
              </li>
            ) : <li key={i} aria-hidden />)}
          </ol>
        )}
      </Hero>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SeasonSelect value={seasonId} onChange={setSeasonId} />
        <input type="search" className="input min-w-0 flex-1 sm:max-w-xs sm:flex-none" placeholder={t('search')} value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <PastSeasonNotice seasonId={seasonId} />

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
