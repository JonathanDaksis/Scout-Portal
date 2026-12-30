import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './lib/auth'
import { useT } from './i18n'
import { Loading } from './components/ui'
import Layout from './components/Layout'
import Login from './pages/Login'
import Leaderboard from './pages/Leaderboard'
import Dashboard from './pages/Dashboard'
import Children from './pages/Children'
import ChildProfile from './pages/ChildProfile'
import Meetings from './pages/Meetings'
import MeetingSheet from './pages/MeetingSheet'
import Reports from './pages/Reports'
import Evaluations from './pages/Evaluations'
import Account from './pages/Account'
import Admin from './pages/admin/Admin'

export default function App() {
  const { profile, loading, unreachable, retry } = useAuth()
  const { t } = useT()

  if (loading) return <Loading />
  if (unreachable) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 px-6 text-center">
        <img src="/logo.png" alt="" className="size-16 rounded-full" />
        <h1 className="text-xl font-semibold">{t('cantReachServer')}</h1>
        <p className="max-w-xs text-sm text-slate-500">{t('cantReachServerHint')}</p>
        <button className="btn btn-primary mt-2 px-6" onClick={retry}>{t('tryAgain')}</button>
      </div>
    )
  }
  if (!profile) return <Login />

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="leaderboard" element={<Leaderboard />} />
        <Route path="children" element={<Children />} />
        <Route path="children/:id" element={<ChildProfile />} />
        <Route path="meetings" element={<Meetings />} />
        <Route path="meetings/:id" element={<MeetingSheet />} />
        <Route path="evaluations" element={<Evaluations />} />
        <Route path="reports" element={<Reports />} />
        <Route path="account" element={<Account />} />
        <Route path="admin" element={<Admin />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
