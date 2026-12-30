// Small pop-ups for every saved action, powered by Sonner (Emil Kowalski's toast library).
// Green = saved, red = error, amber = warning, blue = info. They slide in, stack, can be swiped away,
// pause while hovered or while the tab is hidden, and disappear by themselves.
import { Toaster as Sonner, toast as sonner } from 'sonner'
import { useT } from '../i18n'
import { useTheme } from '../lib/theme'

type Kind = 'ok' | 'error' | 'warning' | 'info'

export function toast(text: string, kind: Kind = 'ok', options: { id?: string; description?: string } = {}) {
  const opts = { ...options, duration: kind === 'error' ? 5000 : kind === 'warning' ? 4000 : 2200 }
  if (kind === 'error') return sonner.error(text, opts)
  if (kind === 'warning') return sonner.warning(text, opts)
  if (kind === 'info') return sonner.info(text, opts)
  return sonner.success(text, opts)
}

export function toastError(err: unknown) {
  toast(err instanceof Error ? err.message : String(err), 'error')
}

export function Toaster() {
  const { lang } = useT()
  const theme = useTheme()
  return (
    <Sonner
      theme={theme}
      position="top-center"
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      richColors
      visibleToasts={3}
      gap={8}
      offset={16}
      // Phones: sit below the status bar / Dynamic Island, never under it.
      mobileOffset={{ top: 'calc(env(safe-area-inset-top) + 12px)', left: 16, right: 16, bottom: 'calc(env(safe-area-inset-bottom) + 12px)' }}
      toastOptions={{
        style: {
          borderRadius: 14,
          fontSize: 14,
          fontWeight: 500,
          padding: '10px 14px',
          boxShadow: '0 8px 24px -8px rgb(0 0 0 / 0.18)',
          fontFamily: 'inherit',
        },
      }}
    />
  )
}
