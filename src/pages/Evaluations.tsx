import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { useT } from '../i18n'
import { api } from '../lib/api'
import { keys, useChildren, useDefaultSectionId, useEvaluations, useSeasons, useSections } from '../lib/queries'
import { bestOf } from '../lib/scoring'
import { EVAL_COUNTED, EVAL_MAX_DEFAULT, EVAL_ROUNDS, type Child, type Evaluation } from '../lib/types'
import { Empty, Hero, HeroStat, HeroSwitch, Loading, Segmented } from '../components/ui'
import { PastSeasonNotice, SeasonSelect } from '../components/SeasonSelect'
import { toast, toastError } from '../components/toast'
import { Avatar } from './Children'

const ROUNDS = Array.from({ length: EVAL_ROUNDS }, (_, i) => i + 1)

/**
 * Three evaluations per semester. Pick the evaluation, then type each scout's score;
 * it saves when you leave the field. The best 2 of the 3 scores count towards the total.
 */
export default function Evaluations() {
  const { t, lang } = useT()
  const qc = useQueryClient()
  const [seasonId, setSeasonId] = useState<string>()
  const [sectionId, setSectionId] = useState<string | null>(null)
  const [round, setRound] = useState('1')
  const { data: sections } = useSections()
  const { data: seasons } = useSeasons()
  const { data: children, isLoading } = useChildren()
  const { data: evals } = useEvaluations(seasonId)
  const defaultSection = useDefaultSectionId()
  const groupId = sectionId ?? defaultSection
  const max = seasons?.find((s) => s.id === seasonId)?.eval_max ?? EVAL_MAX_DEFAULT
  const r = Number(round)

  const scouts = useMemo(() => (children ?? []).filter((c) => c.active && c.section_id === groupId)
    .sort((a, b) => a.full_name.localeCompare(b.full_name)), [children, groupId])
  const byChild = useMemo(() => {
    const m = new Map<string, Map<number, number>>()
    for (const e of evals ?? []) {
      if (!m.has(e.child_id)) m.set(e.child_id, new Map())
      m.get(e.child_id)!.set(e.round, e.score)
    }
    return m
  }, [evals])

  const roundScores = scouts.map((c) => byChild.get(c.id)?.get(r)).filter((x): x is number => x !== undefined)
  const avg = roundScores.length ? Math.round((roundScores.reduce((a, b) => a + b, 0) / roundScores.length) * 10) / 10 : null

  const key = [...keys.evaluations, seasonId]
  const save = async (child: Child, score: number | null) => {
    if (!seasonId) return
    const prev = qc.getQueryData<Evaluation[]>(key)
    qc.setQueryData<Evaluation[]>(key, (list = []) => {
      const rest = list.filter((e) => !(e.child_id === child.id && e.round === r))
      return score === null ? rest : [...rest, { id: `tmp-${child.id}-${r}`, season_id: seasonId, child_id: child.id, round: r, score, created_by: '', updated_at: '' }]
    })
    try {
      await api.put('/evaluations', { season_id: seasonId, child_id: child.id, round: r, score })
      qc.invalidateQueries({ queryKey: keys.evaluations })
      qc.invalidateQueries({ queryKey: keys.leaderboard })
    } catch (err) {
      qc.setQueryData(key, prev)
      toastError(err)
    }
  }

  return (
    <>
      <Hero title={t('navEvaluations')} subtitle={t('evalBestTwoHint', { max })}
        switcher={sections && <HeroSwitch sections={sections} value={groupId} onChange={setSectionId} />}>
        <dl className="mt-5 grid grid-cols-2 gap-3">
          <HeroStat label={`${t('evalScored')} · ${t('evaluationRound', { n: r })}`} value={<span dir="ltr">{roundScores.length} / {scouts.length}</span>} />
          <HeroStat label={t('evalAverage')} value={avg === null ? '—' : avg.toLocaleString(lang === 'ar' ? 'ar-LB' : 'en-GB')} unit={avg === null ? undefined : `/ ${max}`} />
        </dl>
      </Hero>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="w-full sm:w-auto sm:min-w-[24rem]"><Segmented full ariaLabel={t('navEvaluations')} value={round} onChange={setRound}
          options={ROUNDS.map((n) => ({ value: String(n), label: t('evaluationRound', { n }) }))} /></div>
        <SeasonSelect value={seasonId} onChange={setSeasonId} />
      </div>
      <PastSeasonNotice seasonId={seasonId} />

      {isLoading || !seasonId ? <Loading /> : scouts.length === 0 ? <Empty /> : (
        <ul key={`${groupId}-${round}`} className="stagger card list overflow-hidden">
          {scouts.map((c) => {
            const mine = byChild.get(c.id)
            const counted = bestOf([...(mine?.values() ?? [])], EVAL_COUNTED)
            return (
              <li key={c.id} className="row min-h-16">
                <Link to={`/children/${c.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                  <Avatar child={c} />
                  <span className="min-w-0">
                    <span className="block truncate text-[16px] font-medium">{c.full_name}</span>
                    <span className="mt-0.5 flex flex-wrap gap-x-2 text-[12px] text-slate-500" dir="ltr">
                      {ROUNDS.map((n) => (
                        <span key={n} className={n === r ? 'font-semibold text-slate-800' : ''}>E{n} {mine?.get(n) ?? '—'}</span>
                      ))}
                    </span>
                    <span className="block text-[12px] font-medium text-brand-700">{t('evalCounts')}: {counted}</span>
                  </span>
                </Link>
                <ScoreInput value={mine?.get(r)} max={max} label={`${c.full_name} · ${t('evaluationRound', { n: r })}`}
                  onCommit={(v) => save(c, v)} invalidMsg={t('evalOutOfRange', { max })} />
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}

/** A score box that saves when you leave it (or press Enter). Empty clears the score. */
function ScoreInput({ value, max, label, onCommit, invalidMsg }: {
  value: number | undefined; max: number; label: string; onCommit: (v: number | null) => void; invalidMsg: string
}) {
  const [text, setText] = useState(value === undefined ? '' : String(value))
  useEffect(() => { setText(value === undefined ? '' : String(value)) }, [value])

  const commit = () => {
    const trimmed = text.trim()
    if (trimmed === '') { if (value !== undefined) onCommit(null); return }
    const n = Number(trimmed)
    if (!/^\d+$/.test(trimmed) || n > max) {
      toast(invalidMsg, 'warning')
      setText(value === undefined ? '' : String(value))
      return
    }
    if (n !== value) onCommit(n)
  }

  return (
    <label className="flex shrink-0 items-center gap-1.5">
      <input className="input w-16 px-2 text-center tabular-nums" inputMode="numeric" enterKeyHint="done" aria-label={label}
        value={text} onChange={(e) => setText(e.target.value.replace(/[^\d]/g, ''))} onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} placeholder="—" />
      <span className="w-8 text-[13px] text-slate-500 tabular-nums" dir="ltr">/ {max}</span>
    </label>
  )
}
