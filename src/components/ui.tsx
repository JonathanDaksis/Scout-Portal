import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useT } from '../i18n'
import type { Section } from '../lib/types'
import { formatPoints } from '../lib/scoring'
import { SearchIcon, StarIcon, XIcon } from './icons'

// ───────────────────────── Modal / Sheet ─────────────────────────
//
// Phones: a bottom sheet that slides up (iOS drawer curve) and can be dragged down to dismiss,
// following the finger 1:1, with velocity-based dismissal and rubber-banding upward.
// Desktop: a centered dialog that scales from 0.96.
// Every way of closing (✕, Esc, backdrop, drag, or the parent unmounting after a save) animates out:
// on unmount, a non-interactive snapshot of the modal plays the exit animation and removes itself.

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const rootRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const mountedAt = useRef(performance.now())
  const drag = useRef<{ startY: number; startT: number; dy: number } | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  useLayoutEffect(() => {
    const root = rootRef.current
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prevOverflow
      // React StrictMode mounts → unmounts → mounts instantly in development; don't animate that.
      if (!root || performance.now() - mountedAt.current < 80) return
      const ghost = root.cloneNode(true) as HTMLElement
      ghost.setAttribute('aria-hidden', 'true')
      ghost.style.pointerEvents = 'none'
      ghost.querySelector('[data-overlay]')?.classList.replace('overlay-enter', 'overlay-exit')
      const panel = ghost.querySelector<HTMLElement>('[data-panel]')
      panel?.classList.replace('panel-enter', 'panel-exit')
      if (panel) panel.style.transition = 'none'
      document.body.appendChild(ghost)
      const remove = () => ghost.remove()
      panel?.addEventListener('animationend', remove, { once: true })
      setTimeout(remove, 400) // safety net
    }
  }, [])

  const isSheet = () => window.matchMedia('(max-width: 639px)').matches

  const onPointerDown = (e: React.PointerEvent) => {
    if (!isSheet() || (e.target as HTMLElement).closest('button')) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { startY: e.clientY, startT: performance.now(), dy: 0 }
    if (panelRef.current) panelRef.current.style.transition = 'none'
  }
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current
    const panel = panelRef.current
    if (!d || !panel) return
    const raw = e.clientY - d.startY
    // Follow the finger downward; resist progressively upward (rubber band).
    d.dy = raw >= 0 ? raw : -((-raw * 0.55 * 120) / (120 + 0.55 * -raw))
    panel.style.transform = `translateY(${d.dy}px)`
  }
  const onPointerUp = () => {
    const d = drag.current
    const panel = panelRef.current
    drag.current = null
    if (!d || !panel) return
    const velocity = d.dy / Math.max(1, performance.now() - d.startT) // px per ms
    if (d.dy > panel.offsetHeight * 0.25 || (d.dy > 10 && velocity > 0.11)) {
      onClose()
    } else {
      panel.style.transition = 'transform 360ms var(--ease-drawer)'
      panel.style.transform = 'translateY(0)'
    }
  }

  return createPortal(
    <div ref={rootRef} className="fixed inset-0 z-40 flex items-end justify-center sm:items-center sm:p-4">
      <div data-overlay className="overlay-enter absolute inset-0 bg-[var(--overlay)]" onMouseDown={onClose} />
      <div ref={panelRef} data-panel role="dialog" aria-modal="true" aria-label={title}
        className="panel-enter relative flex max-h-[92dvh] w-full flex-col rounded-t-[26px] bg-white shadow-2xl sm:max-w-md sm:rounded-[22px]">
        <div className="touch-none select-none px-5 pt-2.5 sm:pt-5" onPointerDown={onPointerDown}
          onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
          <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-black/15 sm:hidden" aria-hidden />
          <div className="mb-4 flex items-center justify-between gap-4">
            <h2 className="text-lg font-semibold">{title}</h2>
            <button className="pressable -me-1.5 flex size-8 items-center justify-center rounded-full bg-black/[0.05] text-slate-500 hover:bg-black/[0.08]"
              onClick={onClose} aria-label="Close"><XIcon size={16} /></button>
          </div>
        </div>
        <div className="overflow-y-auto overscroll-contain px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">{children}</div>
      </div>
    </div>,
    document.body,
  )
}

// ───────────────────────── Sliding thumb ─────────────────────────

/** Measures the active item and slides a highlight under it (transform + width, interruptible). */
export function useSlidingThumb(activeKey: string | null | undefined, deps: unknown[] = [], axis: 'x' | 'y' = 'x') {
  const containerRef = useRef<HTMLDivElement>(null)
  const items = useRef(new Map<string, HTMLElement>())
  const [box, setBox] = useState<{ pos: number; size: number } | null>(null)
  const [ready, setReady] = useState(false)

  useLayoutEffect(() => {
    const measure = () => {
      const el = activeKey != null ? items.current.get(activeKey) : undefined
      setBox(el ? axis === 'x' ? { pos: el.offsetLeft, size: el.offsetWidth } : { pos: el.offsetTop, size: el.offsetHeight } : null)
    }
    measure()
    const ro = new ResizeObserver(measure)
    if (containerRef.current) ro.observe(containerRef.current)
    return () => ro.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeKey, ...deps])

  // First placement is instant; only later changes slide.
  useEffect(() => {
    if (!box || ready) return
    const id = requestAnimationFrame(() => setReady(true))
    return () => cancelAnimationFrame(id)
  }, [box, ready])

  const register = (key: string) => (el: HTMLElement | null) => {
    if (el) items.current.set(key, el); else items.current.delete(key)
  }
  const dim = axis === 'x' ? 'width' : 'height'
  const thumbStyle: React.CSSProperties | undefined = box ? {
    [dim]: box.size,
    transform: axis === 'x' ? `translateX(${box.pos}px)` : `translateY(${box.pos}px)`,
    transition: ready ? `transform 300ms var(--ease-out), ${dim} 300ms var(--ease-out)` : 'none',
  } : undefined
  return { containerRef, register, thumbStyle }
}

export function Segmented<T extends string | null>({ options, value, onChange, ariaLabel, full = false }: {
  options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; ariaLabel?: string
  /** Stretch to the full width with equal segments (phones). */
  full?: boolean
}) {
  const key = (v: T) => v ?? '__all'
  const { containerRef, register, thumbStyle } = useSlidingThumb(key(value), [options.map((o) => o.label).join('|')])
  return (
    <div ref={containerRef} role="tablist" aria-label={ariaLabel}
      className={`relative ${full ? 'flex w-full' : 'inline-flex max-w-full'} overflow-x-auto rounded-xl bg-black/[0.05] p-1 [scrollbar-width:none]`}>
      {thumbStyle && (
        <span aria-hidden style={thumbStyle}
          className="slide-thumb absolute inset-y-1 left-0 rounded-[9px] bg-[var(--thumb)] shadow-[0_1px_3px_rgb(0_0_0/0.12),0_0_0_0.5px_var(--hairline)]" />
      )}
      {options.map((o) => (
        <button key={key(o.value)} ref={register(key(o.value))} role="tab" aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={`pressable relative z-10 whitespace-nowrap rounded-[9px] py-1.5 text-sm font-medium transition-colors duration-200 ${full ? 'flex-1 px-2' : 'px-4'} ${
            value === o.value ? 'text-slate-900' : 'text-slate-500 hover:text-slate-800'}`}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function SectionTabs({ sections, value, onChange, allowAll = false }: {
  sections: Section[]; value: string | null; onChange: (id: string | null) => void; allowAll?: boolean
}) {
  const { t, pick } = useT()
  const options = [
    ...(allowAll ? [{ value: null as string | null, label: t('all') }] : []),
    ...sections.map((s) => ({ value: s.id as string | null, label: pick(s) })),
  ]
  return <Segmented options={options} value={value} onChange={onChange} ariaLabel={t('section')} />
}

// ───────────────────────── Small pieces ─────────────────────────

export const HERO_BG = 'radial-gradient(85% 110% at 100% 0%, rgba(140,34,46,0.55) 0%, rgba(140,34,46,0) 60%), linear-gradient(150deg, rgba(15,28,66,0.95) 0%, rgba(3,7,20,0.97) 100%)'
/** White button for use on the hero (fixed colours: the theme's white is remapped in dark mode). */
export const HERO_BTN = 'pressable inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#fff] px-4 text-[14px] font-semibold text-[#4a1419] disabled:opacity-60'

/** The oxblood gradient block every main page opens with: group switch, title and the page's key content/numbers. */
export function Hero({ title, subtitle, switcher, action, children, compact = false }: {
  title: string; subtitle?: ReactNode; switcher?: ReactNode; action?: ReactNode; children?: ReactNode
  /** Smaller title, for long names. */
  compact?: boolean
}) {
  return (
    <section className="relative mb-5 overflow-hidden rounded-[28px] p-5 text-[#fff] shadow-[inset_0_0_0_1px_#ffffff1f,0_12px_40px_-12px_rgb(5_10_30/0.5)] sm:p-7" style={{ background: HERO_BG }}>
      {switcher && <div className="mb-4">{switcher}</div>}
      <div className="flex items-start justify-between gap-3">
        <h1 className={`min-w-0 leading-[1.1] font-bold tracking-[-0.03em] ${compact ? 'text-[24px] sm:text-[30px]' : 'text-[32px] sm:text-[40px]'}`}>{title}</h1>
        {action && <div className="shrink-0 pt-1">{action}</div>}
      </div>
      {subtitle && <p className="mt-1 text-[15px] text-[#ffffffbf]">{subtitle}</p>}
      {children}
    </section>
  )
}

/** Translucent group switch for the hero. */
export function HeroSwitch({ sections, value, onChange, allowAll = false }: {
  sections: Section[]; value: string | null; onChange: (id: string | null) => void; allowAll?: boolean
}) {
  const { t, pick } = useT()
  const options = [
    ...(allowAll ? [{ id: null as string | null, label: t('all') }] : []),
    ...sections.map((s) => ({ id: s.id as string | null, label: pick(s) })),
  ]
  return (
    <div role="tablist" aria-label={t('section')} className="inline-flex max-w-full overflow-x-auto rounded-full bg-[#ffffff26] p-1 [scrollbar-width:none]">
      {options.map((o) => (
        <button key={o.id ?? '__all'} role="tab" aria-selected={o.id === value} onClick={() => onChange(o.id)}
          className={`pressable min-h-8 whitespace-nowrap rounded-full px-4 text-[14px] font-semibold transition-colors duration-200 ${o.id === value ? 'bg-[#fff] text-[#4a1419]' : 'text-[#ffffffd9]'}`}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** A big number on the hero. Put several in <dl className="mt-5 grid grid-cols-3 gap-3">. */
export function HeroStat({ label, value, unit }: { label: string; value: ReactNode; unit?: string }) {
  return (
    <div className="min-w-0">
      <dd className="text-[28px] leading-none font-bold tracking-tight tabular-nums">{value}{unit && <span className="ms-1 text-[13px] font-medium text-[#ffffffbf]">{unit}</span>}</dd>
      <dt className="mt-1 text-[12px] leading-snug text-[#ffffffbf]">{label}</dt>
    </div>
  )
}

/** Search field styled for the hero. */
export function HeroSearch({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder}
      className="mt-4 min-h-11 w-full rounded-xl border-0 bg-[#ffffff26] px-4 text-[16px] text-[#fff] outline-none placeholder:text-[#ffffffa6] focus:bg-[#ffffff3d] sm:max-w-sm" />
  )
}

/** Plain title + controls, for the few pages without a hero. */
export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-x-3 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-[34px] font-bold leading-[1.1] tracking-[-0.03em]">{title}</h1>
        {subtitle && <p className="mt-1 text-[15px] text-slate-500">{subtitle}</p>}
      </div>
      {children && <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">{children}</div>}
    </div>
  )
}

export function Spinner({ size = 18 }: { size?: number }) {
  return (
    <svg className="spinner text-slate-400" width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  )
}

export function Loading({ rows = 0 }: { rows?: number }) {
  const { t } = useT()
  if (rows) {
    return (
      <div className="card list" aria-busy="true" aria-label={t('loading')}>
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center gap-3 px-4 py-3.5">
            <div className="skeleton size-9 rounded-full" />
            <div className="flex-1 space-y-2">
              <div className="skeleton h-3 w-1/3 rounded" />
              <div className="skeleton h-2.5 w-1/5 rounded" />
            </div>
          </div>
        ))}
      </div>
    )
  }
  return <div className="flex justify-center py-12" aria-busy="true" aria-label={t('loading')}><Spinner size={22} /></div>
}

export function Empty({ text }: { text?: string }) {
  const { t } = useT()
  return (
    <div className="page-enter flex flex-col items-center gap-3 px-6 py-16 text-center">
      <span className="flex size-14 items-center justify-center rounded-full bg-slate-200/70 text-slate-500" aria-hidden><SearchIcon size={24} /></span>
      <p className="max-w-xs text-[15px] text-slate-500">{text ?? t('noResults')}</p>
    </div>
  )
}

export function StarRating({ value, onChange, size = 'md' }: {
  value: number; onChange?: (v: number) => void; size?: 'sm' | 'md'
}) {
  const px = size === 'sm' ? 15 : 30
  return (
    <div className="inline-flex items-center" dir="ltr">
      {[1, 2, 3, 4, 5].map((n) => {
        const filled = n <= Math.round(value)
        const star = (
          <StarIcon size={px} filled={filled} strokeWidth={1.6}
            className={`transition-colors duration-150 ${filled ? 'text-amber-400' : 'text-slate-300'}`} />
        )
        return onChange ? (
          <button key={n} type="button" className="pressable p-0.5" aria-label={`${n}`}
            onClick={() => onChange(n === value ? 0 : n)}>
            <span key={filled ? 'on' : 'off'} className={filled ? 'check-pop inline-block' : 'inline-block'}>{star}</span>
          </button>
        ) : <span key={n}>{star}</span>
      })}
    </div>
  )
}

export function PointsBadge({ points }: { points: number }) {
  const color = points > 0 ? 'bg-emerald-50 text-emerald-700' : points < 0 ? 'bg-red-50 text-red-700' : 'bg-slate-100 text-slate-500'
  return <span className={`inline-block min-w-11 rounded-lg px-2 py-0.5 text-center text-sm font-semibold tabular-nums ${color}`} dir="ltr">{formatPoints(points)}</span>
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-xs text-slate-500">{hint}</span>}
    </label>
  )
}
