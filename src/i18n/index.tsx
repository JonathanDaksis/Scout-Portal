import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { en, type DictKey } from './en'
import { ar } from './ar'
import type { Lang, Named } from '../lib/types'

const dicts = { en, ar }
const STORAGE_KEY = 'scout-lang'

interface LangCtx {
  lang: Lang
  setLang: (lang: Lang) => void
  t: (key: DictKey, vars?: Record<string, string | number>) => string
  /** Pick the English or Arabic name of a record. */
  pick: (item: Named | null | undefined) => string
  /** Format an ISO date for display. */
  fmtDate: (iso: string) => string
}

const Ctx = createContext<LangCtx | null>(null)

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() =>
    localStorage.getItem(STORAGE_KEY) === 'ar' ? 'ar' : 'en')

  useEffect(() => {
    document.documentElement.lang = lang
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'
    localStorage.setItem(STORAGE_KEY, lang)
  }, [lang])

  const t = useCallback((key: DictKey, vars?: Record<string, string | number>) => {
    let text: string = dicts[lang][key] ?? en[key]
    if (vars) for (const [k, v] of Object.entries(vars)) text = text.replaceAll(`{${k}}`, String(v))
    return text
  }, [lang])

  const pick = useCallback((item: Named | null | undefined) =>
    item ? (lang === 'ar' ? item.name_ar || item.name_en : item.name_en || item.name_ar) : '', [lang])

  const fmtDate = useCallback((iso: string) => {
    const d = iso.length === 10 ? new Date(`${iso}T00:00:00`) : new Date(iso)
    return d.toLocaleDateString(lang === 'ar' ? 'ar-LB' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
  }, [lang])

  const value = useMemo(() => ({ lang, setLang: setLangState, t, pick, fmtDate }), [lang, t, pick, fmtDate])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useT() {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useT must be used inside LangProvider')
  return ctx
}
