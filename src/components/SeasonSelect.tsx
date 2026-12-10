import { useEffect } from 'react'
import { useT } from '../i18n'
import { useSeasons } from '../lib/queries'

/** Season picker; defaults to the current season once loaded. */
export function SeasonSelect({ value, onChange }: { value: string | undefined; onChange: (id: string) => void }) {
  const { t } = useT()
  const { data: seasons } = useSeasons()

  useEffect(() => {
    if (!value && seasons?.length) onChange((seasons.find((s) => s.is_current) ?? seasons[0]).id)
  }, [value, seasons, onChange])

  if (!seasons || seasons.length < 2) return null
  return (
    <select className="input w-auto" value={value ?? ''} onChange={(e) => onChange(e.target.value)} aria-label={t('season')}>
      {seasons.map((s) => (
        <option key={s.id} value={s.id}>{s.name}{s.is_current ? ` (${t('current')})` : ''}</option>
      ))}
    </select>
  )
}

export function PastSeasonNotice({ seasonId }: { seasonId: string | undefined }) {
  const { t } = useT()
  const { data: seasons } = useSeasons()
  const season = seasons?.find((s) => s.id === seasonId)
  if (!season || season.is_current) return null
  return <p className="mb-4 rounded-lg bg-amber-50 px-4 py-2.5 text-sm text-amber-800">{t('pastSeasonNotice')} — {season.name}</p>
}
