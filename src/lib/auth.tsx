import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { api, ApiError } from './api'
import type { Profile } from './types'
import { useT } from '../i18n'

interface AuthCtx {
  profile: Profile | null
  loading: boolean
  /** The server couldn't be reached (not the same as being signed out). */
  unreachable: boolean
  retry: () => void
  isAdmin: boolean
  signIn: (email: string, password: string) => Promise<void>
  refreshProfile: () => Promise<void>
  signOut: () => Promise<void>
}

const Ctx = createContext<AuthCtx | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const { setLang } = useT()
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const [unreachable, setUnreachable] = useState(false)

  const apply = useCallback((p: Profile | null) => {
    setProfile(p)
    if (p?.language) setLang(p.language)
  }, [setLang])

  const refreshProfile = useCallback(async () => {
    try {
      apply(await api.get<Profile>('/me'))
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) apply(null)
      else throw err
    }
  }, [apply])

  // On start-up only a definite 401 means signed out. A slow or failed request (server waking up,
  // weak signal) is retried, and never drops a signed-in leader onto the login screen.
  const load = useCallback(async () => {
    setUnreachable(false)
    setLoading(true)
    const waits = [700, 1500, 3000, 5000]
    for (let i = 0; ; i++) {
      try {
        apply(await api.get<Profile>('/me'))
        break
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) { apply(null); break }
        if (i >= waits.length) { setUnreachable(true); break }
        await new Promise((r) => setTimeout(r, waits[i]))
      }
    }
    setLoading(false)
  }, [apply])

  useEffect(() => { load() }, [load])

  const value: AuthCtx = {
    profile,
    loading,
    unreachable,
    retry: () => { load() },
    isAdmin: Boolean(profile?.is_admin && profile.active),
    signIn: async (email, password) => apply(await api.post<Profile>('/auth/login', { email, password })),
    refreshProfile,
    signOut: async () => {
      await api.post('/auth/logout').catch(() => {})
      setProfile(null)
      window.location.assign('/')
    },
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth() {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
