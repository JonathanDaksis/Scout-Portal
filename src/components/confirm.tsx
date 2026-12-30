import { useEffect, useState } from 'react'
import { useT } from '../i18n'
import { Modal } from './ui'

interface Ask { title: string; message?: string; confirmLabel?: string; danger?: boolean }
interface Pending extends Ask { resolve: (ok: boolean) => void }

let show: ((p: Pending) => void) | null = null

/** In-app "are you sure?" pop-up. Resolves true when confirmed, false when cancelled or dismissed. */
export function confirmDialog(ask: Ask): Promise<boolean> {
  return new Promise((resolve) => {
    if (!show) return resolve(window.confirm([ask.title, ask.message].filter(Boolean).join('\n')))
    show({ ...ask, resolve })
  })
}

/** Mount once near the app root. */
export function ConfirmHost() {
  const { t } = useT()
  const [pending, setPending] = useState<Pending | null>(null)
  useEffect(() => { show = setPending; return () => { show = null } }, [])
  if (!pending) return null
  const done = (ok: boolean) => { pending.resolve(ok); setPending(null) }
  return (
    <Modal title={pending.title} onClose={() => done(false)}>
      <div className="space-y-5 pb-1">
        {pending.message && <p className="text-[15px] leading-relaxed text-slate-600">{pending.message}</p>}
        <div className="grid grid-cols-2 gap-3">
          <button className="btn btn-outline" onClick={() => done(false)} autoFocus>{t('cancel')}</button>
          <button className={`btn ${pending.danger === false ? 'btn-primary' : 'btn-critical'}`} onClick={() => done(true)}>
            {pending.confirmLabel ?? t('delete')}
          </button>
        </div>
      </div>
    </Modal>
  )
}
