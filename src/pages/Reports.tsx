import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useT } from '../i18n'
import type { DictKey } from '../i18n/en'
import {
  fetchSeasonEntries, useAttendance, useCategories, useChildren, useLeaderboard, usePatrols, useProfileNames, useRatingAvgs, useSeasons,
  useSections, type EntryWithRefs,
} from '../lib/queries'
import { attendancePct, rankRows } from '../lib/scoring'
import { ageFrom } from '../lib/grades'
import { downloadWorkbook } from '../lib/export'
import type { EntryKind } from '../lib/types'
import { Empty, Loading, PageHeader, SectionTabs, Spinner } from '../components/ui'
import { DownloadIcon } from '../components/icons'
import { SeasonSelect } from '../components/SeasonSelect'
import { toast, toastError } from '../components/toast'

const kindLabel: Record<EntryKind, DictKey> = {
  parameter: 'kindParameter', meeting_parameter: 'kindMeetingParameter', manual: 'kindManual', rating: 'kindRating',
}

export default function Reports() {
  const { t, pick, fmtDate } = useT()
  const [seasonId, setSeasonId] = useState<string>()
  const [sectionId, setSectionId] = useState<string | null>(null)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [exporting, setExporting] = useState(false)

  const { data: sections } = useSections()
  const { data: seasons } = useSeasons()
  const { data: children } = useChildren()
  const { data: patrols } = usePatrols()
  const { data: categories } = useCategories()
  const { data: board } = useLeaderboard(seasonId)
  const { data: avgs } = useRatingAvgs(seasonId)
  const { data: attendance, isLoading } = useAttendance(seasonId, sectionId, from || null, to || null)
  const names = useProfileNames()

  const childMap = new Map((children ?? []).map((c) => [c.id, c]))
  const sectionName = new Map((sections ?? []).map((s) => [s.id, pick(s)]))
  const patrolName = new Map((patrols ?? []).map((p) => [p.id, p.name]))
  const hasPatrols = (patrols?.length ?? 0) > 0

  const attRows = (attendance ?? [])
    .map((a) => ({ ...a, child: childMap.get(a.child_id), pct: attendancePct(a.held, a.attended) }))
    .filter((a) => a.child?.active)
    .sort((a, b) => (a.child!.full_name).localeCompare(b.child!.full_name))

  const exportExcel = async () => {
    if (!seasonId) return
    setExporting(true)
    try {
      const inSection = (sid: string) => !sectionId || sid === sectionId
      const activeCats = (categories ?? []).filter((c) => c.active)
      const avgMap = new Map((avgs ?? []).map((a) => [`${a.child_id}:${a.category_id}`, a.avg_stars]))

      const leaderboard = (sections ?? []).filter((s) => inSection(s.id)).flatMap((s) =>
        rankRows((board ?? []).filter((r) => r.active && r.section_id === s.id)).map((r) => ({
          [t('section')]: pick(s),
          [t('rank')]: r.rank,
          [t('name')]: r.full_name,
          ...(hasPatrols ? { [t('patrol')]: r.patrol_id ? patrolName.get(r.patrol_id) ?? '' : '' } : {}),
          ...Object.fromEntries(activeCats.map((c) => [pick(c), avgMap.get(`${r.child_id}:${c.id}`) ?? null])),
          [t('total')]: r.total,
        })))

      const entries: EntryWithRefs[] = await fetchSeasonEntries(seasonId)

      const entryRows = entries
        .filter((e) => { const c = childMap.get(e.child_id); return c && inSection(c.section_id) })
        .filter((e) => {
          const d = (e.meeting?.date ?? e.created_at).slice(0, 10)
          return (!from || d >= from) && (!to || d <= to)
        })
        .map((e) => {
          const c = childMap.get(e.child_id)!
          const item = e.kind === 'parameter' ? pick(e.parameter)
            : e.kind === 'meeting_parameter' ? e.meeting_parameter?.name ?? ''
            : e.kind === 'rating' ? pick(e.category) : ''
          return {
            [t('date')]: (e.meeting?.date ?? e.created_at).slice(0, 10),
            [t('name')]: c.full_name,
            [t('section')]: sectionName.get(c.section_id) ?? '',
            [t('type')]: t(kindLabel[e.kind]),
            [t('details')]: item,
            [t('stars')]: e.stars,
            [t('points')]: e.points,
            [t('reason')]: e.reason ?? '',
            [t('by')]: names.get(e.created_by) ?? '',
          }
        })

      const attendanceRows = attRows.map((a) => ({
        [t('name')]: a.child!.full_name,
        [t('section')]: sectionName.get(a.child!.section_id) ?? '',
        [t('held')]: a.held,
        [t('attended')]: a.attended,
        [t('attendance') + ' %']: a.pct,
      }))

      const scoutRows = (children ?? [])
        .filter((ch) => ch.active && inSection(ch.section_id))
        .sort((a, b) => a.full_name.localeCompare(b.full_name))
        .map((ch) => ({
          [t('name')]: ch.full_name,
          [t('nameArabic')]: ch.full_name_ar ?? '',
          [t('section')]: sectionName.get(ch.section_id) ?? '',
          ...(hasPatrols ? { [t('patrol')]: ch.patrol_id ? patrolName.get(ch.patrol_id) ?? '' : '' } : {}),
          [t('gender')]: ch.gender ? t(ch.gender) : '',
          [t('birthdate')]: ch.birthdate ?? '',
          [t('age')]: ageFrom(ch.birthdate),
          [t('grade')]: ch.grade ?? '',
          [t('school')]: ch.school ?? '',
          [t('phone')]: ch.phone ?? '',
          [t('email')]: ch.email ?? '',
          [t('address')]: ch.address ?? '',
          [t('confessionFather')]: ch.confession_father ?? '',
        }))

      const seasonName = seasons?.find((s) => s.id === seasonId)?.name ?? 'season'
      await downloadWorkbook(`scout-scores-${seasonName.replace(/\s+/g, '-')}-${new Date().toISOString().slice(0, 10)}`, [
        { name: t('leaderboardTitle'), rows: leaderboard },
        { name: t('history'), rows: entryRows },
        { name: t('attendance'), rows: attendanceRows },
        { name: t('childrenTitle'), rows: scoutRows },
      ])
      toast(t('toastExported'))
    } catch (err) { toastError(err) } finally { setExporting(false) }
  }

  return (
    <>
      <PageHeader title={t('reportsTitle')}>
        <SeasonSelect value={seasonId} onChange={setSeasonId} />
      </PageHeader>

      <div className="card mb-5 flex flex-wrap items-end gap-3 p-4">
        {sections && <SectionTabs sections={sections} value={sectionId} onChange={setSectionId} allowAll />}
        <label className="block">
          <span className="label">{t('from')}</span>
          <input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="block">
          <span className="label">{t('to')}</span>
          <input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
        <div className="ms-auto text-end">
          <button className="btn btn-primary" onClick={exportExcel} disabled={exporting || !seasonId}>
            {exporting ? <Spinner size={16} /> : <DownloadIcon size={16} />}{exporting ? t('exporting') : t('downloadExcel')}
          </button>
          <p className="mt-1 max-w-xs text-xs text-slate-500">{t('exportHint')}</p>
        </div>
      </div>

      <h2 className="mb-3 text-lg font-semibold">{t('attendance')}</h2>
      {isLoading || !seasonId ? <Loading /> : attRows.length === 0 ? <Empty /> : (
        <div className="card overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>{t('name')}</th>
                <th className="hidden sm:table-cell">{t('section')}</th>
                <th className="text-end">{t('attended')}</th>
                <th className="w-1/3">{t('attendance')}</th>
              </tr>
            </thead>
            <tbody className="stagger">
              {attRows.map((a) => (
                <tr key={a.child_id}>
                  <td><Link to={`/children/${a.child_id}`} className="font-medium hover:underline">{a.child!.full_name}</Link></td>
                  <td className="hidden text-slate-500 sm:table-cell">{sectionName.get(a.child!.section_id)}</td>
                  <td className="text-end tabular-nums" dir="ltr">{a.attended} / {a.held}</td>
                  <td>
                    {a.pct === null ? <span className="text-slate-300">—</span> : (
                      <div className="flex items-center gap-2">
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                          <div className={`h-full rounded-full ${a.pct >= 75 ? 'bg-emerald-500' : a.pct >= 50 ? 'bg-amber-400' : 'bg-red-400'}`}
                            style={{ width: `${a.pct}%` }} />
                        </div>
                        <span className="w-10 text-end text-sm tabular-nums">{a.pct}%</span>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-xs text-slate-400">{from || to ? `${from ? fmtDate(from) : '…'} → ${to ? fmtDate(to) : '…'}` : ''}</p>
    </>
  )
}
