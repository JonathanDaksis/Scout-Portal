import { useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useT } from '../../i18n'
import { useAuth } from '../../lib/auth'
import { api } from '../../lib/api'
import { keys, useProfiles, useSections } from '../../lib/queries'
import { optimistic } from '../../lib/optimistic'
import type { Profile } from '../../lib/types'
import { confirmDialog } from '../../components/confirm'
import { Field, Loading, Modal, Segmented } from '../../components/ui'
import { toast, toastError } from '../../components/toast'
import { ChevronIcon, PlusIcon } from '../../components/icons'

export default function LeadersAdmin() {
  const { t, pick } = useT()
  const qc = useQueryClient()
  const { profile: me } = useAuth()
  const { data: profiles, isLoading } = useProfiles()
  const { data: sections } = useSections()
  const [adding, setAdding] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const [resetting, setResetting] = useState<Profile | null>(null)

  // Every change shows on screen at once; the server is told in the background and the change is undone if it fails.
  const setProfiles = (fn: (p: Profile) => Profile | null) => (list: Profile[]) => list.flatMap((p) => fn(p) ?? [])

  const patch = (p: Profile, values: Partial<Profile>) => {
    if ('active' in values) toast(t(values.active ? 'toastLeaderEnabled' : 'toastLeaderDisabled'), values.active ? 'ok' : 'info')
    else toast(t('toastRoleUpdated'))
    return optimistic<Profile>(qc, keys.profiles, setProfiles((x) => (x.id === p.id ? { ...x, ...values } : x)),
      () => api.patch(`/profiles/${p.id}`, values))
  }

  const approve = (p: Profile) => {
    toast(t('toastApproved', { name: p.full_name }))
    return optimistic<Profile>(qc, keys.profiles, setProfiles((x) => (x.id === p.id ? { ...x, pending: false, active: true } : x)),
      () => api.post(`/profiles/${p.id}/approve`))
  }

  const reject = async (p: Profile) => {
    if (!(await confirmDialog({ title: p.full_name, message: t('rejectConfirm', { name: p.full_name }), confirmLabel: t('reject') }))) return
    toast(t('toastRejected'), 'info')
    optimistic<Profile>(qc, keys.profiles, setProfiles((x) => (x.id === p.id ? null : x)), () => api.del(`/profiles/${p.id}`))
  }

  const remove = async (p: Profile) => {
    if (!(await confirmDialog({ title: p.full_name, message: t('deleteLeaderConfirm') }))) return
    setOpenId(null)
    toast(t('deleted'), 'info')
    optimistic<Profile>(qc, keys.profiles, setProfiles((x) => (x.id === p.id ? null : x)), () => api.del(`/profiles/${p.id}`))
  }

  if (isLoading) return <Loading />
  const pending = (profiles ?? []).filter((p) => p.pending)
  const leaders = (profiles ?? []).filter((p) => !p.pending)
  const open = leaders.find((p) => p.id === openId) ?? null
  const groupName = (p: Profile) => pick(sections?.find((x) => x.id === p.section_id))

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 max-w-xl text-[15px] text-slate-500">{t('leaderHint')}</p>
        <button className="btn btn-primary shrink-0" onClick={() => setAdding(true)}><PlusIcon size={16} />{t('addLeader')}</button>
      </div>

      {pending.length > 0 && (
        <section className="mb-6">
          <h3 className="group-title">{t('pendingRequests')} · {pending.length}</h3>
          <ul className="card list overflow-hidden">
            {pending.map((p) => (
              <li key={p.id} className="px-4 py-3">
                <p className="truncate text-[16px] font-medium">{p.full_name}</p>
                <p className="mb-2.5 truncate text-[13px] text-slate-500" dir="ltr">{p.email}</p>
                <div className="flex gap-2">
                  <button className="btn btn-primary btn-sm" onClick={() => approve(p)}>{t('approve')}</button>
                  <button className="btn btn-ghost btn-sm text-red-600" onClick={() => reject(p)}>{t('reject')}</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <ul className="stagger card list overflow-hidden">
        {leaders.map((p) => (
          <li key={p.id}>
            <button type="button" className={`row min-h-16 w-full text-start ${p.active ? '' : 'opacity-60'}`} onClick={() => setOpenId(p.id)}>
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-600/12 text-[14px] font-semibold text-brand-700">
                {p.full_name.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase()}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[16px] font-medium">{p.full_name}{p.id === me?.id && <span className="text-[13px] font-normal text-slate-500"> ({t('you')})</span>}</span>
                <span className="block truncate text-[13px] text-slate-500">{p.nickname && <span className="font-medium text-brand-700">“{p.nickname}” · </span>}<span dir="ltr">{p.email}</span></span>
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1">
                <span className={`chip ${p.section_id ? 'bg-slate-100 text-slate-700' : 'bg-amber-50 text-amber-700'}`}>{p.section_id ? groupName(p) : t('noGroup')}</span>
                {(p.is_admin || !p.active) && <span className="text-[12px] text-slate-500">{[p.is_admin && t('admin'), !p.active && t('inactive')].filter(Boolean).join(' · ')}</span>}
              </span>
              <ChevronIcon size={16} className="shrink-0 text-slate-400 rtl:-scale-x-100" />
            </button>
          </li>
        ))}
      </ul>

      {open && (
        <Modal title={open.full_name} onClose={() => setOpenId(null)}>
          <div className="space-y-5 pb-2">
            <p className="-mt-2 truncate text-[14px] text-slate-500" dir="ltr">{open.email}</p>
            <NicknameField key={open.id} profile={open} onSave={(nickname) => patch(open, { nickname })} />
            <div>
              <p className="label">{t('defaultGroup')}</p>
              <Segmented ariaLabel={t('defaultGroup')} value={open.section_id ?? null}
                options={[{ value: null as string | null, label: t('noGroup') }, ...(sections ?? []).map((x) => ({ value: x.id as string | null, label: pick(x) }))]}
                onChange={(v) => patch(open, { section_id: v })} />
              <p className="mt-1.5 text-[12px] text-slate-500">{t('leaderGroupHint')}</p>
            </div>
            <div>
              <p className="group-title !px-0">{t('leaderAccount')}</p>
              <ul className="list overflow-hidden rounded-[14px] bg-slate-50">
                {open.id !== me?.id && (
                  <>
                    <li><button className="row w-full text-start" onClick={() => patch(open, { is_admin: !open.is_admin })}>
                      <span className="flex-1">{open.is_admin ? t('removeAdmin') : t('makeAdmin')}</span></button></li>
                    <li><button className="row w-full text-start" onClick={() => patch(open, { active: !open.active })}>
                      <span className={`flex-1 ${open.active ? 'text-red-600' : ''}`}>{open.active ? t('deactivate') : t('reactivate')}</span></button></li>
                  </>
                )}
                <li><button className="row w-full text-start" onClick={() => { setOpenId(null); setResetting(open) }}>
                  <span className="flex-1">{t('resetPassword')}</span></button></li>
                {open.id !== me?.id && !open.active && (
                  <li><button className="row w-full text-start text-red-600" onClick={() => remove(open)}>
                    <span className="flex-1">{t('deleteLeader')}</span></button></li>
                )}
              </ul>
              {open.id !== me?.id && open.active && <p className="mt-1.5 px-1 text-[12px] text-slate-500">{t('deleteNeedsInactive')}</p>}
            </div>
          </div>
        </Modal>
      )}
      {adding && <AddLeaderModal onClose={() => setAdding(false)} />}
      {resetting && <ResetPasswordModal profile={resetting} onClose={() => setResetting(null)} />}
    </>
  )
}

function AddLeaderModal({ onClose }: { onClose: () => void }) {
  const { t } = useT()
  const qc = useQueryClient()
  const { pick } = useT()
  const { data: sections } = useSections()
  const [form, setForm] = useState({ full_name: '', email: '', password: '' })
  const [group, setGroup] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (form.password.length < 8) return toast(t('passwordTooShort'), 'warning')
    setBusy(true)
    try {
      await api.post('/profiles', { ...form, section_id: group ?? sections?.[0]?.id ?? null })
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
        <div>
          <p className="label">{t('defaultGroup')}</p>
          <Segmented ariaLabel={t('defaultGroup')} value={group ?? sections?.[0]?.id ?? null} onChange={setGroup}
            options={(sections ?? []).map((x) => ({ value: x.id as string | null, label: pick(x) }))} />
        </div>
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

/** Saves when you leave the field or press Enter, and only if the text changed. */
function NicknameField({ profile, onSave }: { profile: Profile; onSave: (nickname: string | null) => void }) {
  const { t } = useT()
  const [text, setText] = useState(profile.nickname ?? '')
  const commit = () => {
    const next = text.trim()
    if (next !== (profile.nickname ?? '')) onSave(next || null)
  }
  return (
    <div>
      <label className="label" htmlFor="nickname">{t('nickname')}</label>
      <input id="nickname" className="input" value={text} maxLength={40} placeholder={t('nicknamePlaceholder')}
        onChange={(e) => setText(e.target.value)} onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }} />
      <p className="mt-1.5 text-[12px] text-slate-500">{t('nicknameHint')}</p>
    </div>
  )
}
