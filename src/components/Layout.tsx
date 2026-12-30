import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate, useNavigationType } from 'react-router-dom'
import { useT } from '../i18n'
import { useAuth } from '../lib/auth'
import { api } from '../lib/api'
import { setTheme, useTheme } from '../lib/theme'
import type { DictKey } from '../i18n/en'
import { Modal, useSlidingThumb } from './ui'
import { useProfiles } from '../lib/queries'
import { toast } from './toast'
import {
  CalendarIcon, ChartIcon, ChevronIcon, GearIcon, HomeIcon, GlobeIcon, LogoutIcon, MenuIcon, MoonIcon, SidebarIcon, SunIcon, TrophyIcon, UserIcon, UsersIcon,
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

/** A full-width settings row that switches language (used in the phone "More" sheet). */
function LangRow() {
  const { lang, setLang, t } = useT()
  const { profile } = useAuth()
  const toggle = async () => {
    const next = lang === 'ar' ? 'en' : 'ar'
    setLang(next)
    toast(next === 'ar' ? 'تم التبديل إلى العربية' : 'Switched to English', 'info', { id: 'lang' })
    if (profile) await api.patch('/me', { language: next }).catch(() => {})
  }
  return (
    <button type="button" onClick={toggle} className="row w-full">
      <GlobeIcon size={20} className="shrink-0 text-brand-700" />
      <span className="flex-1 text-start">{t('switchLang')}</span>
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

const MORE = '__more'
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
  const tabs = links.filter((l) => ['/', '/meetings', '/children', '/leaderboard'].includes(l.to))
  const moreLinks = links.filter((l) => !tabs.includes(l))
  const current = activeTab(location.pathname, links)
  const moreActive = ['/reports', '/admin', '/account'].some((p) => location.pathname.startsWith(p))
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

  // Phone tab bar: the pill follows the active tab, or the finger while scrubbing along the bar.
  const navigate = useNavigate()
  const [dragKey, setDragKey] = useState<string | null>(null)
  const activeBarKey = moreActive ? MORE : current
  const shownKey = dragKey ?? activeBarKey
  const bar = useSlidingThumb(shownKey, [links.length, t('navMore')], 'x')
  const barDrag = useBarScrub(bar.containerRef, setDragKey, (key) => {
    if (key === MORE) setMenuOpen(true)
    else if (key !== current) navigate(key)
  })

  // Phone: the "More" sheet (Reports, Admin, Account, appearance, language, sign out).
  const [menuOpen, setMenuOpen] = useState(false)
  useEffect(() => { setMenuOpen(false) }, [location.pathname])

  // Opening a page starts at its top. Back/forward (POP) is left alone so the browser returns you where you were.
  const navType = useNavigationType()
  useLayoutEffect(() => {
    if (navType !== 'POP') window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
  }, [location.pathname, navType])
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

      <main style={{ paddingTop: 'max(1rem, env(safe-area-inset-top))' }}
        className={`ps-[max(1rem,env(safe-area-inset-left))] pe-[max(1rem,env(safe-area-inset-right))] pb-[calc(5.5rem+min(env(safe-area-inset-bottom),12px))] md:pe-0 md:!pt-8 md:pb-16 md:transition-[padding] md:duration-300 md:ease-[var(--ease-drawer)] motion-reduce:transition-none ${
        collapsed ? 'md:ps-[76px]' : 'md:ps-60'}`}>
        <div key={location.pathname} className="page-enter mx-auto max-w-6xl md:px-8">
          <Outlet />
        </div>
      </main>

      {/* Phone: bottom tab bar with a sliding pill. Tap a tab, or press and drag along the bar to scrub between tabs. */}
      <nav aria-label={t('menu')} className="material fixed inset-x-0 bottom-0 z-30 border-t md:hidden"
        style={{ borderColor: 'var(--hairline)', paddingBottom: 'min(env(safe-area-inset-bottom), 12px)', paddingInline: 'env(safe-area-inset-left) env(safe-area-inset-right)' }}>
        <ul ref={bar.containerRef as unknown as React.RefObject<HTMLUListElement>} className="relative mx-auto grid max-w-lg touch-pan-y select-none grid-cols-5 py-1" {...barDrag}>
          {bar.thumbStyle && (
            <span aria-hidden style={bar.thumbStyle}
              className="slide-thumb pointer-events-none absolute inset-y-1 left-0 rounded-[14px] bg-brand-600/12" />
          )}
          {tabs.map((l) => {
            const on = shownKey === l.to
            const Icon = l.icon
            return (
              <li key={l.to}>
                <NavLink to={l.to} end={l.to === '/'} ref={bar.register(l.to)} aria-current={current === l.to ? 'page' : undefined} draggable={false}
                  className={`pressable relative z-10 flex h-[42px] flex-col items-center justify-center gap-px text-[10px] font-medium transition-colors duration-200 ${on ? 'text-brand-700' : 'text-slate-500'}`}>
                  <span key={current === l.to ? 'on' : 'off'} className={current === l.to ? 'tab-settle' : 'inline-flex'}><Icon size={22} strokeWidth={on ? 2.1 : 1.6} /></span>
                  <span className="max-w-full truncate px-1">{t(l.key)}</span>
                </NavLink>
              </li>
            )
          })}
          <li>
            <button type="button" ref={bar.register(MORE)} onClick={() => setMenuOpen(true)} aria-haspopup="dialog" aria-expanded={menuOpen}
              className={`pressable relative z-10 flex h-[42px] w-full flex-col items-center justify-center gap-px text-[10px] font-medium transition-colors duration-200 ${shownKey === MORE ? 'text-brand-700' : 'text-slate-500'}`}>
              <span className="relative inline-flex"><MenuIcon size={22} strokeWidth={shownKey === MORE ? 2.1 : 1.6} />{badge('/admin')}</span>
              <span>{t('navMore')}</span>
            </button>
          </li>
        </ul>
      </nav>

      {menuOpen && (
        <Modal title={t('navMore')} onClose={() => setMenuOpen(false)}>
          <div className="-mx-1 pb-2">
            <ul className="list overflow-hidden rounded-[14px] bg-slate-50">
              {moreLinks.map((l) => {
                const Icon = l.icon
                return (
                  <li key={l.to}>
                    <NavLink to={l.to} onClick={() => setMenuOpen(false)} className="row">
                      <Icon size={20} className="shrink-0 text-brand-700" />
                      <span className="flex-1">{t(l.key)}</span>
                      {l.to === '/admin' && badge('/admin') ? <span className="chip bg-red-600 text-on-accent">{pendingCount}</span> : null}
                      <ChevronIcon size={16} className="text-slate-400 rtl:-scale-x-100" />
                    </NavLink>
                  </li>
                )
              })}
              <li>
                <NavLink to="/account" onClick={() => setMenuOpen(false)} className="row">
                  <UserIcon size={20} className="shrink-0 text-brand-700" />
                  <span className="min-w-0 flex-1 truncate">{firstName}</span>
                  <ChevronIcon size={16} className="text-slate-400 rtl:-scale-x-100" />
                </NavLink>
              </li>
            </ul>
            <ul className="list mt-4 overflow-hidden rounded-[14px] bg-slate-50">
              <li>
                <label htmlFor="drawer-theme" className="row cursor-pointer">
                  <span key={theme} className="icon-swap shrink-0 text-brand-700">{theme === 'dark' ? <MoonIcon size={20} /> : <SunIcon size={20} />}</span>
                  <span className="flex-1">{t('darkMode')}</span>
                  <ThemeSwitch id="drawer-theme" />
                </label>
              </li>
              <li><LangRow /></li>
            </ul>
            <ul className="list mt-4 overflow-hidden rounded-[14px] bg-slate-50">
              <li>
                <button type="button" onClick={signOut} className="row w-full text-red-600">
                  <LogoutIcon size={20} className="shrink-0 rtl:-scale-x-100" />{t('signOut')}
                </button>
              </li>
            </ul>
          </div>
        </Modal>
      )}
    </div>
  )
}

/**
 * Press and drag along the phone tab bar: the pill follows the finger tab by tab (a small hysteresis keeps plain taps
 * as taps), and the tab under the finger opens when it lets go. Registered tabs are found by position, not by id.
 */
function useBarScrub(
  containerRef: React.RefObject<HTMLDivElement | null>,
  setKey: (key: string | null) => void,
  commit: (key: string) => void,
) {
  const s = useRef<{ x: number; id: number; dragging: boolean; key: string | null } | null>(null)
  const justDragged = useRef(false)
  const keyAt = (x: number) => {
    const cells = containerRef.current?.querySelectorAll<HTMLElement>('li')
    if (!cells) return null
    for (const li of cells) {
      const r = li.getBoundingClientRect()
      if (x >= r.left && x <= r.right) {
        const el = li.firstElementChild as HTMLElement | null
        return el?.tagName === 'A' ? new URL((el as HTMLAnchorElement).href).pathname : MORE
      }
    }
    return null
  }
  return {
    onPointerDown: (e: React.PointerEvent) => { s.current = { x: e.clientX, id: e.pointerId, dragging: false, key: null }; justDragged.current = false },
    onPointerMove: (e: React.PointerEvent) => {
      const d = s.current
      if (!d) return
      if (!d.dragging) {
        if (Math.abs(e.clientX - d.x) < 10) return
        d.dragging = true
        e.currentTarget.setPointerCapture(d.id)
      }
      const key = keyAt(e.clientX)
      if (key && key !== d.key) { d.key = key; setKey(key) }
    },
    onPointerUp: () => {
      const d = s.current
      s.current = null
      if (!d?.dragging) return
      justDragged.current = true
      setKey(null)
      if (d.key) commit(d.key)
    },
    onPointerCancel: () => { s.current = null; setKey(null) },
    onClickCapture: (e: React.MouseEvent) => { if (justDragged.current) { e.preventDefault(); e.stopPropagation(); justDragged.current = false } },
  }
}
