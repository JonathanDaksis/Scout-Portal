import { Navigate, useSearchParams } from 'react-router-dom'
import { useT } from '../../i18n'
import type { DictKey } from '../../i18n/en'
import { useAuth } from '../../lib/auth'
import { useProfiles } from '../../lib/queries'
import { PageHeader } from '../../components/ui'
import ChildrenAdmin from './ChildrenAdmin'
import PatrolsAdmin from './PatrolsAdmin'
import { CategoriesAdmin, ParametersAdmin } from './PointsSettings'
import LeadersAdmin from './LeadersAdmin'
import SeasonsAdmin from './SeasonsAdmin'
import ActivityLog from './ActivityLog'

const tabs: [string, DictKey, () => React.JSX.Element][] = [
  ['children', 'tabChildren', ChildrenAdmin],
  ['patrols', 'tabPatrols', PatrolsAdmin],
  ['parameters', 'tabParameters', ParametersAdmin],
  ['ratings', 'tabRatings', CategoriesAdmin],
  ['leaders', 'tabLeaders', LeadersAdmin],
  ['seasons', 'tabSeasons', SeasonsAdmin],
  ['activity', 'tabActivity', ActivityLog],
]

export default function Admin() {
  const { t } = useT()
  const { isAdmin } = useAuth()
  const [params, setParams] = useSearchParams()
  const { data: profiles } = useProfiles()
  const pendingCount = (profiles ?? []).filter((p) => p.pending).length
  if (!isAdmin) return <Navigate to="/" replace />

  const current = tabs.find(([key]) => key === params.get('tab')) ?? tabs[0]
  const Tab = current[2]

  return (
    <>
      <PageHeader title={t('adminTitle')} />
      <div className="mb-5 flex gap-1 overflow-x-auto border-b border-slate-200">
        {tabs.map(([key, label]) => (
          <button key={key} onClick={() => setParams({ tab: key })}
            className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
              key === current[0] ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>
            {t(label)}
            {key === 'leaders' && pendingCount > 0 && (
              <span className="ms-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-brand-600 px-1.5 text-[11px] font-semibold text-on-accent">
                {pendingCount}
              </span>
            )}
          </button>
        ))}
      </div>
      <Tab />
    </>
  )
}
