// Light / dark theme. The choice is saved per device; with no saved choice the system setting is followed.
// index.html applies the class before first paint, so there's no flash of the wrong theme.
import { useSyncExternalStore } from 'react'

export type Theme = 'light' | 'dark'
const KEY = 'scout-theme'
const media = () => window.matchMedia('(prefers-color-scheme: dark)')
const listeners = new Set<() => void>()

function saved(): Theme | null {
  const v = localStorage.getItem(KEY)
  return v === 'light' || v === 'dark' ? v : null
}
function current(): Theme {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light'
}
function apply(theme: Theme) {
  const root = document.documentElement
  root.classList.toggle('dark', theme === 'dark')
  root.style.colorScheme = theme
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0b1220' : '#ffffff')
  listeners.forEach((l) => l())
}

// Follow the system while the user hasn't picked a theme.
if (typeof window !== 'undefined') {
  media().addEventListener('change', (e) => { if (!saved()) apply(e.matches ? 'dark' : 'light') })
}

export function setTheme(theme: Theme) {
  localStorage.setItem(KEY, theme)
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  // Cross-fade the whole page instead of an abrupt brightness jump, where the browser supports it.
  const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown }
  if (doc.startViewTransition && !reduce) doc.startViewTransition(() => apply(theme))
  else apply(theme)
}

export function useTheme(): Theme {
  return useSyncExternalStore(
    (l) => { listeners.add(l); return () => listeners.delete(l) },
    current,
  )
}
