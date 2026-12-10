import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigationType } from 'react-router-dom'
import { useT } from '../i18n'
import { useAuth } from '../lib/auth'
import { api } from '../lib/api'
import { setTheme, useTheme } from '../lib/theme'
import type { DictKey } from '../i18n/en'
import { useSlidingThumb } from './ui'
import { useProfiles } from '../lib/queries'
import { toast } from './toast'
import {
  CalendarIcon, ChartIcon, GearIcon, HomeIcon, GlobeIcon, LogoutIcon, MenuIcon, MoonIcon, SidebarIcon, SunIcon, TrophyIcon, UserIcon, UsersIcon, XIcon,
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
  const firstName = profile?.full_name?.split(' ')[0] || t('navAccount')

  // Phone side panel.
  const [menuOpen, setMenuOpen] = useState(false)
  const drawerRef = useRef<HTMLElement>(null)
  const drawerDrag = useDrawerDrag(drawerRef, () => setMenuOpen(false))
  useEffect(() => { setMenuOpen(false) }, [location.pathname])

  // Opening a page starts at its top. Back/forward (POP) is left alone so the browser returns you where you were.
  const navType = useNavigationType()
  useLayoutEffect(() => {
    if (navType !== 'POP') window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
  }, [location.pathname, navType])
  useEffect(() => {
    if (!menuOpen) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false)
    window.addEventListener('keydown', onKey)
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onKey) }
  }, [menuOpen])
  const sidebarLabel = t(collapsed ? 'expandSidebar' : 'collapseSidebar')

  return (
    <div className="min-h-dvh overflow-x-clip">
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

      {/* Phone: slim top bar. The menu button slides out the same side panel as on desktop. */}
      <header className="material sticky top-0 z-30 shadow-[0_0.5px_0_var(--hairline-strong)] md:hidden"
        style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        <div className="flex items-center gap-1 px-2 py-2">
          <button className="btn btn-ghost relative shrink-0 px-2.5" onClick={() => setMenuOpen(true)}
            aria-label={t('menu')} aria-expanded={menuOpen} aria-controls="phone-menu">
            <MenuIcon size={22} />{badge('/admin')}
          </button>
          <NavLink to="/" className="pressable flex min-w-0 items-center gap-2 font-bold tracking-tight text-brand-700">
            <img src="/logo.png" alt="" className="size-8 shrink-0 rounded-full" />
            <span className="truncate">{t('appName')}</span>
          </NavLink>
          <ThemeSwitch className="ms-auto me-1" />
        </div>
      </header>

      <main className={`px-4 pt-6 pb-[calc(2.5rem+env(safe-area-inset-bottom))] md:pe-0 md:pt-8 md:pb-16 md:transition-[padding] md:duration-300 md:ease-[var(--ease-drawer)] motion-reduce:transition-none ${
        collapsed ? 'md:ps-[76px]' : 'md:ps-60'}`}>
        <div key={location.pathname} className="page-enter mx-auto max-w-6xl md:px-8">
          <Outlet />
        </div>
      </main>

      {/* Phone: slide-out side panel. Tap outside, press Esc, or swipe it back to close. */}
      <div className={`fixed inset-0 z-40 md:hidden ${menuOpen ? '' : 'pointer-events-none'}`}>
        <div className={`absolute inset-0 bg-[var(--overlay)] transition-opacity duration-300 motion-reduce:transition-none ${menuOpen ? 'opacity-100' : 'opacity-0'}`}
          onClick={() => setMenuOpen(false)} aria-hidden />
        <aside id="phone-menu" ref={drawerRef} role="dialog" aria-modal="true" aria-label={t('menu')} inert={!menuOpen}
          {...drawerDrag}
          className={`absolute inset-y-0 start-0 flex w-[min(18rem,85vw)] touch-pan-y flex-col overflow-y-auto bg-[var(--color-canvas)] shadow-2xl transition-transform duration-[380ms] ease-[var(--ease-drawer)] motion-reduce:transition-none ${
            menuOpen ? 'translate-x-0' : '-translate-x-[105%] rtl:translate-x-[105%]'}`}
          style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}>
          <div className="mx-3 mt-3 mb-4 flex items-center gap-2">
            <NavLink to="/" className="pressable flex min-w-0 flex-1 items-center gap-2.5 px-2 font-bold tracking-tight text-brand-700">
              <img src="/logo.png" alt="" className="size-9 shrink-0 rounded-full" />
              <span className="truncate text-[17px]">{t('appName')}</span>
            </NavLink>
            <button className="btn btn-ghost shrink-0 px-2.5" onClick={() => setMenuOpen(false)} aria-label={t('closeMenu')}>
              <XIcon size={18} />
            </button>
          </div>

          <nav className="mx-3 flex flex-col gap-0.5">
            {links.map((l) => {
              const active = current === l.to
              const Icon = l.icon
              return (
                <NavLink key={l.to} to={l.to} end={l.to === '/'} onClick={() => setMenuOpen(false)}
                  className={`pressable flex items-center gap-3 rounded-xl px-3 py-3 text-[16px] font-medium transition-colors duration-200 ${
                    active ? 'bg-brand-600/12 text-brand-700' : 'text-slate-600 active:bg-black/[0.05]'}`}>
                  <span className="relative shrink-0"><Icon size={21} strokeWidth={active ? 2.2 : 1.8} />{badge(l.to)}</span>
                  {t(l.key)}
                </NavLink>
              )
            })}
          </nav>

          <div className="mx-3 mt-auto mb-4 flex flex-col gap-1 border-t border-black/[0.06] pt-3">
            <label htmlFor="drawer-theme" className="flex cursor-pointer items-center gap-2.5 px-2.5 py-1.5 text-[15px] font-medium text-slate-600">
              <span key={theme} className="icon-swap shrink-0">{theme === 'dark' ? <MoonIcon size={18} /> : <SunIcon size={18} />}</span>
              <span className="flex-1 truncate">{t('darkMode')}</span>
              <ThemeSwitch id="drawer-theme" />
            </label>
            <LangToggle className="w-full justify-start py-2.5 text-[15px] font-medium" />
            <div className="flex items-center gap-1">
              <NavLink to="/account" onClick={() => setMenuOpen(false)}
                className={({ isActive }) => `btn btn-ghost min-w-0 flex-1 justify-start gap-2.5 px-2.5 py-2.5 text-[15px] font-medium ${isActive ? 'bg-brand-600/12 text-brand-700' : ''}`}>
                <UserIcon size={18} className="shrink-0" /><span className="truncate">{firstName}</span>
              </NavLink>
              <button className="btn btn-ghost shrink-0 px-2.5 py-2.5" onClick={signOut} aria-label={t('signOut')} title={t('signOut')}>
                <LogoutIcon size={18} className="rtl:-scale-x-100" />
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  )
}

/**
 * Swipe the phone side panel back to close it. It follows the finger 1:1 once a horizontal drag is clear
 * (8px hysteresis, so taps and vertical scrolling still work) and closes past 30% of its width or on a quick flick.
 */
function useDrawerDrag(ref: React.RefObject<HTMLElement | null>, close: () => void) {
  const s = useRef<{ x: number; y: number; t: number; dx: number; dragging: boolean; id: number } | null>(null)
  const justDragged = useRef(false)
  const dir = () => (document.documentElement.dir === 'rtl' ? -1 : 1)
  return {
    onPointerDown: (e: React.PointerEvent) => {
      s.current = { x: e.clientX, y: e.clientY, t: performance.now(), dx: 0, dragging: false, id: e.pointerId }
      justDragged.current = false
    },
    onPointerMove: (e: React.PointerEvent) => {
      const d = s.current
      const el = ref.current
      if (!d || !el) return
      const dx = (e.clientX - d.x) * dir()   // negative = toward closing
      if (!d.dragging) {
        if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(e.clientY - d.y)) return
        d.dragging = true
        el.setPointerCapture(d.id)
        el.style.transition = 'none'
      }
      // 1:1 toward closing; resist the other way (rubber band).
      d.dx = dx < 0 ? dx : (dx * 0.55 * 60) / (60 + 0.55 * dx)
      el.style.transform = `translateX(${d.dx * dir()}px)`
    },
    onPointerUp: () => {
      const d = s.current
      const el = ref.current
      s.current = null
      if (!d?.dragging || !el) return
      justDragged.current = true
      const velocity = -d.dx / Math.max(1, performance.now() - d.t)
      // Hand back to the CSS transition from where the finger left it.
      el.style.transition = ''
      el.style.transform = ''
      if (-d.dx > el.offsetWidth * 0.3 || (d.dx < -10 && velocity > 0.11)) close()
    },
    onPointerCancel: () => {
      const el = ref.current
      s.current = null
      if (el) { el.style.transition = ''; el.style.transform = '' }
    },
    // A drag that ends over a link must not also count as a tap on it.
    onClickCapture: (e: React.MouseEvent) => {
      if (justDragged.current) { e.preventDefault(); justDragged.current = false }
    },
  }
}