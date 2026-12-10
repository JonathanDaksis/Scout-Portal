import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './lib/auth'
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
import Account from './pages/Account'
import Admin from './pages/admin/Admin'

export default function App() {
  const { profile, loading } = useAuth()

  if (loading) return <Loading />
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
        <Route path="reports" element={<Reports />} />
        <Route path="account" element={<Account />} />
        <Route path="admin" element={<Admin />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
