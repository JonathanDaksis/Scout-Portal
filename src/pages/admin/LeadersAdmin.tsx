import { useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useT } from '../../i18n'
import { useAuth } from '../../lib/auth'
import { api } from '../../lib/api'
import { keys, useProfiles } from '../../lib/queries'
import type { Profile } from '../../lib/types'
import { Field, Loading, Modal } from '../../components/ui'
import { toast, toastError } from '../../components/toast'
import { PlusIcon } from '../../components/icons'

export default function LeadersAdmin() {
  const { t } = useT()
  const qc = useQueryClient()
  const { profile: me } = useAuth()
  const { data: profiles, isLoading } = useProfiles()
  const [adding, setAdding] = useState(false)
  const [resetting, setResetting] = useState<Profile | null>(null)

  const patch = async (p: Profile, values: Partial<Profile>) => {
    try {
      await api.patch(`/profiles/${p.id}`, values)
      qc.invalidateQueries({ queryKey: keys.profiles })
      if ('active' in values) toast(t(values.active ? 'toastLeaderEnabled' : 'toastLeaderDisabled'), values.active ? 'ok' : 'info')
      else toast(t('toastRoleUpdated'))
    } catch (err) { toastError(err) }
  }

  const approve = async (p: Profile) => {
    try {
      await api.post(`/profiles/${p.id}/approve`)
      qc.invalidateQueries({ queryKey: keys.profiles })
      toast(t('toastApproved', { name: p.full_name }))
    } catch (err) { toastError(err) }
  }

  const reject = async (p: Profile) => {
    if (!confirm(t('rejectConfirm', { name: p.full_name }))) return
    try {
      await api.del(`/profiles/${p.id}`)
      qc.invalidateQueries({ queryKey: keys.profiles })
      toast(t('toastRejected'), 'info')
    } catch (err) { toastError(err) }
  }

  if (isLoading) return <Loading />
  const pending = (profiles ?? []).filter((p) => p.pending)
  const leaders = (profiles ?? []).filter((p) => !p.pending)
  return (
    <>
      {pending.length > 0 && (
        <section className="card mb-6 p-4 shadow-[0_0_0_1.5px_var(--color-brand-500)]">
          <h2 className="mb-3 flex items-center gap-2 font-semibold">
            {t('pendingRequests')}
            <span className="chip bg-brand-600 text-on-accent">{pending.length}</span>
          </h2>
          <ul className="stagger divide-y divide-black/[0.05]">
            {pending.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-2 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{p.full_name}</p>
                  <p className="truncate text-sm text-slate-500" dir="ltr">{p.email}</p>
                </div>
                <button className="btn btn-primary btn-sm" onClick={() => approve(p)}>{t('approve')}</button>
                <button className="btn btn-danger btn-sm" onClick={() => reject(p)}>{t('reject')}</button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-slate-600">{t('leaderHint')}</p>
        <button className="btn btn-primary" onClick={() => setAdding(true)}><PlusIcon size={16} />{t('addLeader')}</button>
      </div>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>{t('name')}</th><th>{t('email')}</th><th /><th /></tr></thead>
          <tbody className="stagger">
            {leaders.map((p) => {
              const self = p.id === me?.id
              return (
                <tr key={p.id} className={p.active ? '' : 'text-slate-400'}>
                  <td className="font-medium">{p.full_name}{self && <span className="text-xs text-slate-400"> ({t('you')})</span>}</td>
                  <td dir="ltr" className="text-start">{p.email}</td>
                  <td>
                    <span className={`chip ${p.is_admin ? 'bg-brand-50 text-brand-700' : 'bg-slate-100 text-slate-600'}`}>
                      {p.is_admin ? t('admin') : t('leader')}
                    </span>
                    {!p.active && <span className="chip ms-1 bg-red-50 text-red-700">{t('inactive')}</span>}
                  </td>
                  <td className="whitespace-nowrap text-end">
                    <div className="row-actions">
                    {!self && <>
                      <button className="btn btn-soft btn-sm" onClick={() => patch(p, { is_admin: !p.is_admin })}>
                        {p.is_admin ? t('removeAdmin') : t('makeAdmin')}
                      </button>
                      <button className="btn btn-soft btn-sm" onClick={() => patch(p, { active: !p.active })}>
                        {p.active ? t('deactivate') : t('reactivate')}
                      </button>
                    </>}
                    <button className="btn btn-soft btn-sm" onClick={() => setResetting(p)}>{t('resetPassword')}</button>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {adding && <AddLeaderModal onClose={() => setAdding(false)} />}
      {resetting && <ResetPasswordModal profile={resetting} onClose={() => setResetting(null)} />}
    </>
  )
}

function AddLeaderModal({ onClose }: { onClose: () => void }) {
  const { t } = useT()
  const qc = useQueryClient()
  const [form, setForm] = useState({ full_name: '', email: '', password: '' })
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (form.password.length < 8) return toast(t('passwordTooShort'), 'warning')
    setBusy(true)
    try {
      await api.post('/profiles', form)
      qc.invalidateQueries({ queryKey: keys.profiles })
      toast(t('leaderCreated'))
      onClose()
    } catch (err) { toastError(err); setBusy(false) }
  }

  return (
    <Modal title={t('addLeader')} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label={t('fullName')}>
          <input className="input" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} required autoFocus />
        </Field>
        <Field label={t('email')}>
          <input className="input" type="email" dir="ltr" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
        </Field>
        <Field label={t('tempPassword')}>
          <input className="input" type="text" dir="ltr" autoComplete="off" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
        </Field>
        <button className="btn btn-primary w-full" disabled={busy}>{t('addLeader')}</button>
      </form>
    </Modal>
  )
}

function ResetPasswordModal({ profile, onClose }: { profile: Profile; onClose: () => void }) {
  const { t } = useT()
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (password.length < 8) return toast(t('passwordTooShort'), 'warning')
    setBusy(true)
    try {
      await api.post(`/profiles/${profile.id}/password`, { password })
      toast(t('passwordReset'))
      onClose()
    } catch (err) { toastError(err); setBusy(false) }
  }

  return (
    <Modal title={t('resetPassword')} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label={t('newPasswordFor', { name: profile.full_name })}>
          <input className="input" type="text" dir="ltr" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} required autoFocus />
        </Field>
        <button className="btn btn-primary w-full" disabled={busy}>{t('resetPassword')}</button>
      </form>
    </Modal>
  )
}
