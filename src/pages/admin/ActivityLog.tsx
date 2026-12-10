import { useQuery } from '@tanstack/react-query'
import { useT } from '../../i18n'
import { api } from '../../lib/api'
import { useChildren, useProfileNames } from '../../lib/queries'
import { formatPoints } from '../../lib/scoring'
import { Empty, Loading } from '../../components/ui'

interface AuditRow {
  id: string
  action: 'INSERT' | 'UPDATE' | 'DELETE'
  old_data: { child_id: string; points: number; reason: string | null } | null
  new_data: { child_id: string; points: number; reason: string | null } | null
  user_id: string | null
  at: string
}

const actionStyle = {
  INSERT: 'bg-emerald-50 text-emerald-700',
  UPDATE: 'bg-sky-50 text-sky-700',
  DELETE: 'bg-red-50 text-red-700',
}

export default function ActivityLog() {
  const { t, lang } = useT()
  const names = useProfileNames()
  const { data: children } = useChildren()
  const childName = new Map((children ?? []).map((c) => [c.id, c.full_name]))

  const { data, isLoading } = useQuery({ queryKey: ['audit'], queryFn: () => api.get<AuditRow[]>('/audit') })

  if (isLoading) return <Loading />
  if (!data?.length) return <Empty />

  const label = { INSERT: t('add'), UPDATE: t('edit'), DELETE: t('delete') }
  return (
    <div className="card overflow-x-auto">
      <table className="table">
        <thead><tr><th>{t('date')}</th><th>{t('by')}</th><th>{t('action')}</th><th>{t('name')}</th><th>{t('details')}</th></tr></thead>
        <tbody className="stagger">
          {data.map((row) => {
            const rec = row.new_data ?? row.old_data
            const pts = row.action === 'UPDATE' && row.old_data && row.new_data && row.old_data.points !== row.new_data.points
              ? `${formatPoints(row.old_data.points)} → ${formatPoints(row.new_data.points)}`
              : rec ? formatPoints(rec.points) : ''
            return (
              <tr key={row.id}>
                <td className="whitespace-nowrap text-xs text-slate-500">
                  {new Date(row.at).toLocaleString(lang === 'ar' ? 'ar-LB' : 'en-GB', { dateStyle: 'short', timeStyle: 'short' })}
                </td>
                <td>{row.user_id ? names.get(row.user_id) : '—'}</td>
                <td><span className={`rounded px-2 py-0.5 text-xs font-medium ${actionStyle[row.action]}`}>{label[row.action]}</span></td>
                <td>{rec ? childName.get(rec.child_id) ?? '—' : '—'}</td>
                <td className="text-sm"><span dir="ltr" className="font-semibold">{pts}</span> {rec?.reason ?? ''}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
