import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { useT } from '../../i18n'
import type { DictKey } from '../../i18n/en'
import { useAuth } from '../../lib/auth'
import { useProfiles } from '../../lib/queries'
import { Hero, HERO_BTN } from '../../components/ui'
import { BackIcon, CalendarIcon, ChartIcon, ChevronIcon, StarIcon, UserIcon, UsersIcon, CheckIcon } from '../../components/icons'
import ChildrenAdmin from './ChildrenAdmin'
import PatrolsAdmin from './PatrolsAdmin'
import { CategoriesAdmin, ParametersAdmin } from './PointsSettings'
import LeadersAdmin from './LeadersAdmin'
import SeasonsAdmin from './SeasonsAdmin'
import ActivityLog from './ActivityLog'

type Icon = typeof UsersIcon
const tabs: { key: string; label: DictKey; Page: () => React.JSX.Element; icon: Icon }[] = [
  { key: 'children', label: 'tabChildren', Page: ChildrenAdmin, icon: UsersIcon },
  { key: 'leaders', label: 'tabLeaders', Page: LeadersAdmin, icon: UserIcon },
  { key: 'parameters', label: 'tabParameters', Page: ParametersAdmin, icon: CheckIcon },
  { key: 'ratings', label: 'tabRatings', Page: CategoriesAdmin, icon: StarIcon },
  { key: 'patrols', label: 'tabPatrols', Page: PatrolsAdmin, icon: UsersIcon },
  { key: 'seasons', label: 'tabSeasons', Page: SeasonsAdmin, icon: CalendarIcon },
  { key: 'activity', label: 'tabActivity', Page: ActivityLog, icon: ChartIcon },
]

/**
 * Phone: a settings-style menu; tapping a row opens that section with a back link.
 * Desktop: the same menu stays on the left and the section opens on the right.
 */
export default function Admin() {
  const { t } = useT()
  const { isAdmin } = useAuth()
  const [params] = useSearchParams()
  const { data: profiles } = useProfiles()
  const pendingCount = (profiles ?? []).filter((p) => p.pending).length
  if (!isAdmin) return <Navigate to="/" replace />

  const requested = tabs.find((x) => x.key === params.get('tab'))
  const current = requested ?? tabs[0]
  const Page = current.Page
  const open = Boolean(requested)   // phone: show the section instead of the menu

  return (
    <>
      <div className={open ? 'hidden md:block' : ''}>
        <Hero title={t('adminTitle')}
          action={pendingCount > 0 ? <Link to="/admin?tab=leaders" className={HERO_BTN}>{t('pendingRequests')} · {pendingCount}</Link> : undefined} />
      </div>
      <div className="md:grid md:grid-cols-[13.5rem_minmax(0,1fr)] md:items-start md:gap-8">
        <nav aria-label={t('adminTitle')} className={`${open ? 'hidden' : ''} md:sticky md:top-6 md:block`}>
          <ul className="card list overflow-hidden">
            {tabs.map(({ key, label, icon: Icon }) => {
              const active = key === current.key
              return (
                <li key={key}>
                  <Link to={`/admin?tab=${key}`} aria-current={active ? 'page' : undefined}
                    className={`row min-h-12 ${active ? 'md:bg-brand-600/10 md:text-brand-700' : ''}`}>
                    <Icon size={20} className="shrink-0 text-brand-700" />
                    <span className="min-w-0 flex-1 truncate text-[16px]">{t(label)}</span>
                    {key === 'leaders' && pendingCount > 0 && <span className="chip bg-red-600 text-on-accent">{pendingCount}</span>}
                    <ChevronIcon size={16} className="text-slate-400 md:hidden rtl:-scale-x-100" />
                  </Link>
                </li>
              )
            })}
          </ul>
        </nav>

        <section className={`${open ? '' : 'hidden'} min-w-0 md:block`}>
          <Link to="/admin" className="pressable -ms-1 mb-1 inline-flex min-h-9 items-center gap-0.5 text-[17px] text-brand-700 md:hidden">
            <BackIcon size={20} className="rtl:-scale-x-100" />{t('adminTitle')}
          </Link>
          <h2 className="mb-4 text-[34px] font-bold leading-[1.1] tracking-[-0.03em] md:hidden">{t(current.label)}</h2>
          <h2 className="mb-4 hidden text-xl font-semibold md:block">{t(current.label)}</h2>
          <Page />
        </section>
      </div>
    </>
  )
}
