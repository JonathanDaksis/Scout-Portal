import { useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useT } from '../../i18n'
import { api } from '../../lib/api'
import { useSeasons } from '../../lib/queries'
import { suggestSemesterName } from '../../lib/semesters'
import { EVAL_MAX_DEFAULT, type Season } from '../../lib/types'
import { Field, Loading } from '../../components/ui'
import { toast, toastError } from '../../components/toast'

export default function SeasonsAdmin() {
  const { t, fmtDate } = useT()
  const qc = useQueryClient()
  const { data: seasons, isLoading } = useSeasons()
  const current = seasons?.find((s) => s.is_current)
  const currentName = current?.name
  const [evalMax, setEvalMax] = useState<string | null>(null)
  const [typed, setName] = useState<string | null>(null)
  const name = typed ?? (seasons ? suggestSemesterName(new Date(), currentName) : '')
  const [confirmName, setConfirmName] = useState('')
  const [busy, setBusy] = useState(false)

  const rename = async (s: Season) => {
    const next = prompt(t('rename'), s.name)?.trim()
    if (!next || next === s.name) return
    try { await api.patch(`/seasons/${s.id}`, { name: next }); qc.invalidateQueries(); toast(t('toastSeasonRenamed')) } catch (err) { toastError(err) }
  }

  const saveEvalMax = async (e: FormEvent) => {
    e.preventDefault()
    if (!current) return
    const n = Number(evalMax)
    if (!Number.isInteger(n) || n < 1 || n > 1000) return
    try {
      await api.patch(`/seasons/${current.id}`, { eval_max: n })
      setEvalMax(null)
      qc.invalidateQueries()   // totals and leaderboards use it
      toast(t('toastEvalMaxSaved'))
    } catch (err) { toastError(err) }
  }

  const start = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      await api.post('/seasons/start', { name: name.trim() })
      setName(null)
      setConfirmName('')
      qc.invalidateQueries()   // everything depends on the current season
      toast(t('seasonStarted'))
    } catch (err) { toastError(err) } finally { setBusy(false) }
  }

  if (isLoading) return <Loading />
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>{t('season')}</th><th>{t('started')}</th><th>{t('ended')}</th><th /></tr></thead>
          <tbody className="stagger">
            {(seasons ?? []).map((s) => (
              <tr key={s.id}>
                <td className="font-medium">
                  {s.name}
                  {s.is_current && <span className="chip ms-2 bg-brand-50 text-brand-700">{t('current')}</span>}
                </td>
                <td>{fmtDate(s.started_at)}</td>
                <td>{s.ended_at ? fmtDate(s.ended_at) : '—'}</td>
                <td className="text-end"><button className="btn btn-soft btn-sm" onClick={() => rename(s)}>{t('rename')}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {current && (
        <form onSubmit={saveEvalMax} className="card space-y-3 p-5 lg:col-span-2">
          <h2 className="font-semibold">{t('evalMax')} · {current.name}</h2>
          <p className="text-sm text-slate-600">{t('evalMaxHint')}</p>
          <div className="flex items-center gap-2">
            <input className="input w-28 text-center tabular-nums" inputMode="numeric" aria-label={t('evalMax')}
              value={evalMax ?? String(current.eval_max ?? EVAL_MAX_DEFAULT)} onChange={(e) => setEvalMax(e.target.value.replace(/[^\d]/g, ''))} />
            <button className="btn btn-primary" disabled={evalMax === null || !evalMax || Number(evalMax) === (current.eval_max ?? EVAL_MAX_DEFAULT)}>{t('save')}</button>
          </div>
        </form>
      )}

      <form onSubmit={start} className="card space-y-4 p-5">
        <h2 className="font-semibold">{t('startNewSeason')}</h2>
        <p className="text-sm text-slate-600">{t('newSeasonHint')}</p>
        <Field label={t('seasonName')}>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} required />
        </Field>
        <Field label={t('typeToConfirm')}>
          <input className="input" value={confirmName} onChange={(e) => setConfirmName(e.target.value)} required />
        </Field>
        <button className="btn w-full bg-amber-600 text-on-accent hover:bg-amber-700"
          disabled={busy || !name.trim() || name.trim() !== confirmName.trim()}>
          {t('startNewSeason')}
        </button>
      </form>
    </div>
  )
}
