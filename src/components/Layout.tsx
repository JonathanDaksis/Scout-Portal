import { useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useT } from '../i18n'
import { useAuth } from '../lib/auth'
import { api } from '../lib/api'
import { setTheme, useTheme } from '../lib/theme'
import type { DictKey } from '../i18n/en'
import { useSlidingThumb } from './ui'
import { useProfiles } from '../lib/queries'
import { toast } from './toast'
import {
  CalendarIcon, ChartIcon, GearIcon, HomeIcon, GlobeIcon, LogoutIcon, MoonIcon, SidebarIcon, SunIcon, TrophyIcon, UserIcon, UsersIcon,
} from './icons'

export function LangToggle({ compact = false, className = '' }: { compact?: boolean; className?: string }) {
  const { lang, setLang, t } = useT()
  const { profile } = useAuth()
  const toggle = async () => {
    const next = lang === 'ar' ? 'en' : 'ar'
    setLang(next)
    toast(next === 'ar' ? 'تم التبديل إلى العربية' : 'Switched to English', 'info', { id: 'lang' })
    if (profile) await api.patch('/me', { language: next }).catch(() => {})
  }
  return (
    <button className={`btn btn-ghost gap-2.5 px-2.5 ${className}`} onClick={toggle} aria-label={t('switchLang')} title={compact ? t('switchLang') : undefined}>
      <GlobeIcon size={18} className="shrink-0" />{!compact && <span>{t('switchLang')}</span>}
    </button>
  )
}

/** iOS-style switch: on = dark mode. The knob shows a sun (light) or a moon (dark). */
export function ThemeSwitch({ id, className = '' }: { id?: string; className?: string }) {
  const { t } = useT()
  const theme = useTheme()
  const dark = theme === 'dark'
  const toggle = () => {
    setTheme(dark ? 'light' : 'dark')
    toast(t(dark ? 'toastLightOn' : 'toastDarkOn'), 'info', { id: 'theme' })
  }
  return (
    <button id={id} type="button" role="switch" aria-checked={dark} aria-label={t('darkMode')}
      title={t(dark ? 'darkMode' : 'lightMode')} onClick={toggle}
      className={`relative inline-flex h-[31px] w-[51px] shrink-0 items-center rounded-full p-[2px] transition-colors duration-200 motion-reduce:transition-none ${
        dark ? 'bg-brand-600' : 'bg-black/[0.12]'} ${className}`}>
      <span className={`flex size-[27px] items-center justify-center rounded-full bg-[#fff] shadow-[0_2px_6px_rgb(0_0_0/0.2),0_0_0_0.5px_rgb(0_0_0/0.04)] transition-transform duration-300 ease-[var(--ease-out)] motion-reduce:transition-none ${
        dark ? 'translate-x-5 rtl:-translate-x-5' : ''}`}>
        <span key={theme} className="icon-swap">
          {dark ? <MoonIcon size={15} className="text-[#8a3138]" /> : <SunIcon size={15} className="text-[#d97706]" />}
        </span>
      </span>
    </button>
  )
}

type Link = { to: string; key: DictKey; icon: typeof TrophyIcon }

const SIDEBAR_KEY = 'scout-sidebar-collapsed'

/** Which top-level tab a path belongs to (so /children/123 keeps "Scouts" active). */
function activeTab(pathname: string, links: Link[]) {
  if (pathname === '/') return '/'
  return links.find((l) => l.to !== '/' && pathname.startsWith(l.to))?.to ?? null
}

export default function Layout() {
  const { t } = useT()
  const { isAdmin, profile, signOut } = useAuth()
  const theme = useTheme()
  const location = useLocation()
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(SIDEBAR_KEY) === '1')
  const toggleSidebar = () => {
    localStorage.setItem(SIDEBAR_KEY, collapsed ? '0' : '1')
    setCollapsed(!collapsed)
  }

  const links: Link[] = [
    { to: '/', key: 'navDashboard', icon: HomeIcon },
    { to: '/meetings', key: 'navMeetings', icon: CalendarIcon },
    { to: '/children', key: 'navChildren', icon: UsersIcon },
    { to: '/leaderboard', key: 'navLeaderboard', icon: TrophyIcon },
    { to: '/reports', key: 'navReports', icon: ChartIcon },
    ...(isAdmin ? [{ to: '/admin', key: 'navAdmin' as DictKey, icon: GearIcon }] : []),
  ]
  const current = activeTab(location.pathname, links)
  const { data: profiles } = useProfiles()
  const pendingCount = isAdmin ? (profiles ?? []).filter((p) => p.pending).length : 0
  /** Red count on the Admin icon while sign-ups wait for approval. */
  const badge = (to: string) => to === '/admin' && pendingCount > 0 && (
    <span key={pendingCount} aria-label={`${pendingCount} ${t('pendingRequests')}`}
      className="badge-pop absolute -end-1.5 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-[#fff] ring-2 ring-[var(--color-canvas)]">
      {pendingCount}
    </span>
  )
  const { containerRef, register, thumbStyle } = useSlidingThumb(current, [t('navLeaderboard'), links.length, collapsed], 'y')
  // Phone tab bar: a highlight that glides to the active tab.
  const tabBar = useSlidingThumb(current, [links.length], 'x')
  /** Tapping the tab you're already on scrolls back to the top (iOS convention). */
  const onTabClick = (to: string) => (e: React.MouseEvent) => {
    if (location.pathname !== to) return
    e.preventDefault()
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' })
  }
  const firstName = profile?.full_name?.split(' ')[0] || t('navAccount')
  const sidebarLabel = t(collapsed ? 'expandSidebar' : 'collapseSidebar')

  return (
    <div className="min-h-dvh">
      {/* Desktop / tablet: side panel (on the right in Arabic). Collapses to an icon rail. */}
      <aside className={`material fixed inset-y-0 start-0 z-30 hidden flex-col overflow-hidden whitespace-nowrap shadow-[0.5px_0_0_var(--hairline-strong)] transition-[width] duration-300 ease-[var(--ease-drawer)] motion-reduce:transition-none md:flex rtl:shadow-[-0.5px_0_0_var(--hairline-strong)] ${
        collapsed ? 'w-[76px]' : 'w-60'}`}>
        <div className={`mx-3 mt-4 mb-5 flex gap-2 ${collapsed ? 'flex-col items-center' : 'items-center'}`}>
          <NavLink to="/" title={collapsed ? t('appName') : undefined}
            className={`pressable flex min-w-0 items-center gap-2.5 font-bold tracking-tight text-brand-700 ${collapsed ? '' : 'flex-1 px-2'}`}>
            <img src="/logo.png" alt="" className="size-9 shrink-0 rounded-full" />
            {!collapsed && <span className="truncate text-[17px]">{t('appName')}</span>}
          </NavLink>
          <button className="btn btn-ghost shrink-0 px-2.5" onClick={toggleSidebar}
            aria-label={sidebarLabel} title={sidebarLabel} aria-expanded={!collapsed}>
            <SidebarIcon size={18} className="rtl:-scale-x-100" />
          </button>
        </div>

        <nav ref={containerRef} className="relative mx-3 flex flex-col gap-0.5">
          {thumbStyle && (
            <span aria-hidden style={thumbStyle} className="slide-thumb absolute inset-x-0 top-0 rounded-xl bg-brand-600/12" />
          )}
          {links.map((l) => {
            const active = current === l.to
            const Icon = l.icon
            return (
              <NavLink key={l.to} to={l.to} end={l.to === '/'} ref={register(l.to)}
                title={collapsed ? t(l.key) : undefined} aria-label={collapsed ? t(l.key) : undefined}
                className={`pressable relative z-10 flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-medium transition-colors duration-200 ${
                  collapsed ? 'justify-center' : ''} ${
                  active ? 'text-brand-700' : 'text-slate-600 hover:bg-black/[0.04] hover:text-slate-900'}`}>
                <span className="relative shrink-0"><Icon size={20} strokeWidth={active ? 2.2 : 1.8} />{badge(l.to)}</span>
                {!collapsed && t(l.key)}
              </NavLink>
            )
          })}
        </nav>

        <div className="mx-3 mt-auto mb-4 flex flex-col gap-1 border-t border-black/[0.06] pt-3">
          {collapsed ? (
            <ThemeSwitch className="mx-auto my-1" />
          ) : (
            <label htmlFor="sidebar-theme"
              className="flex cursor-pointer items-center gap-2.5 px-2.5 py-1.5 text-[15px] font-medium text-slate-600">
              <span key={theme} className="icon-swap shrink-0">{theme === 'dark' ? <MoonIcon size={18} /> : <SunIcon size={18} />}</span>
              <span className="flex-1 truncate">{t('darkMode')}</span>
              <ThemeSwitch id="sidebar-theme" />
            </label>
          )}
          <div className={`flex gap-1 ${collapsed ? 'flex-col' : 'items-center'}`}>
            <NavLink to="/account" title={collapsed ? firstName : undefined} aria-label={collapsed ? firstName : undefined}
              className={({ isActive }) => `btn btn-ghost min-w-0 gap-2.5 px-2.5 py-2.5 text-[15px] font-medium ${
                collapsed ? 'justify-center' : 'flex-1 justify-start'} ${isActive ? 'bg-brand-600/12 text-brand-700' : ''}`}>
              <UserIcon size={18} className="shrink-0" />{!collapsed && <span className="truncate">{firstName}</span>}
            </NavLink>
            <button className="btn btn-ghost shrink-0 px-2.5 py-2.5" onClick={signOut} aria-label={t('signOut')} title={t('signOut')}>
              <LogoutIcon size={18} className="rtl:-scale-x-100" />
            </button>
          </div>
        </div>
      </aside>

      {/* Phone: slim top bar for account actions; navigation lives in the bottom tab bar. */}
      <header className="material sticky top-0 z-30 shadow-[0_0.5px_0_var(--hairline-strong)] md:hidden">
        <div className="flex items-center gap-2 px-3 py-2">
          <NavLink to="/" className="pressable flex min-w-0 items-center gap-2 font-bold tracking-tight text-brand-700">
            <img src="/logo.png" alt="" className="size-8 shrink-0 rounded-full" />
            <span className="truncate">{t('appName')}</span>
          </NavLink>
          <div className="ms-auto flex shrink-0 items-center">
            <ThemeSwitch className="me-1" />
            <NavLink to="/account" aria-label={t('navAccount')}
              className={({ isActive }) => `btn btn-ghost px-2.5 ${isActive ? 'bg-brand-600/12 text-brand-700' : ''}`}>
              <UserIcon size={18} />
            </NavLink>
            <button className="btn btn-ghost px-2.5" onClick={signOut} aria-label={t('signOut')}>
              <LogoutIcon size={18} className="rtl:-scale-x-100" />
            </button>
          </div>
        </div>
      </header>

      <main className={`px-4 pt-6 pb-[calc(6rem+env(safe-area-inset-bottom))] md:pe-0 md:pt-8 md:pb-16 md:transition-[padding] md:duration-300 md:ease-[var(--ease-drawer)] motion-reduce:transition-none ${
        collapsed ? 'md:ps-[76px]' : 'md:ps-60'}`}>
        <div key={location.pathname} className="page-enter mx-auto max-w-6xl md:px-8">
          <Outlet />
        </div>
      </main>

      {/* Phone: iOS-style bottom tab bar. */}
      <nav className="material fixed inset-x-0 bottom-0 z-30 flex shadow-[0_-0.5px_0_var(--hairline-strong)] md:hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <div ref={tabBar.containerRef} className="relative flex w-full">
          {tabBar.thumbStyle && (
            <span aria-hidden style={tabBar.thumbStyle} className="slide-thumb pointer-events-none absolute inset-y-1 left-0 flex px-1">
              <span className="w-full rounded-2xl bg-brand-600/14" />
            </span>
          )}
          {links.map((l) => {
            const active = current === l.to
            const Icon = l.icon
            return (
              <NavLink key={l.to} to={l.to} end={l.to === '/'} ref={tabBar.register(l.to)} onClick={onTabClick(l.to)}
                className={`pressable relative flex min-w-0 flex-1 flex-col items-center gap-0.5 pt-2 pb-2 text-[10.5px] font-medium transition-colors duration-200 ${
                  active ? 'text-brand-700' : 'text-slate-500'}`}>
                <span className={`relative ${active ? 'tab-settle' : ''}`}><Icon size={24} strokeWidth={active ? 2.2 : 1.8} />{badge(l.to)}</span>
                <span className="max-w-full truncate px-1">{t(l.key)}</span>
              </NavLink>
            )
          })}
        </div>
      </nav>
    </div>
  )
}
