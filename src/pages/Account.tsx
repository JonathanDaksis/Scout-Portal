import { useEffect, useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useT } from '../i18n'
import { useAuth } from '../lib/auth'
import { api } from '../lib/api'
import { keys } from '../lib/queries'
import { Field, Hero, Segmented } from '../components/ui'
import { toast, toastError } from '../components/toast'
import type { Lang } from '../lib/types'

export default function Account() {
  const { t, lang, setLang } = useT()
  const { profile, refreshProfile } = useAuth()
  const qc = useQueryClient()
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')

  useEffect(() => { setName(profile?.full_name ?? '') }, [profile?.full_name])

  const changeLang = async (next: Lang) => {
    if (next === lang) return
    setLang(next)
    toast(next === 'ar' ? 'تم التبديل إلى العربية' : 'Switched to English', 'info', { id: 'lang' })
    await api.patch('/me', { language: next }).catch(() => {})
  }

  const saveProfile = async (e: FormEvent) => {
    e.preventDefault()
    try {
      await api.patch('/me', { full_name: name.trim(), language: lang })
      await refreshProfile()
      qc.invalidateQueries({ queryKey: keys.profiles })
      toast(t('toastProfileSaved'))
    } catch (err) { toastError(err) }
  }

  const changePassword = async (e: FormEvent) => {
    e.preventDefault()
    if (password.length < 8) return toast(t('passwordTooShort'), 'warning')
    try {
      await api.post('/me/password', { password })
      setPassword('')
      toast(t('passwordReset'))
    } catch (err) { toastError(err) }
  }

  return (
    <div className="max-w-md">
      <Hero title={profile?.nickname?.trim() || profile?.full_name?.trim().split(/\s+/)[0] || t('accountTitle')}
        subtitle={<span dir="ltr">{profile?.email}</span>}
        action={profile?.is_admin ? <span className="rounded-full bg-[#ffffff26] px-3 py-1 text-[13px] font-semibold">{t('adminTitle')}</span> : undefined}>
        <p className="mt-4 text-[13px] text-[#ffffffbf]">{t('accountTitle')}</p>
      </Hero>
      <form onSubmit={saveProfile} className="card mb-6 space-y-4 p-5">
        <Field label={t('fullName')}>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} required />
        </Field>
        <button className="btn btn-primary">{t('save')}</button>
      </form>
      <section className="card mb-6 space-y-3 p-5">
        <h2 className="font-semibold">{t('language')}</h2>
        <Segmented<Lang> ariaLabel={t('language')} value={lang} onChange={changeLang}
          options={[{ value: 'en', label: 'English' }, { value: 'ar', label: 'العربية' }]} />
      </section>
      <form onSubmit={changePassword} className="card space-y-4 p-5">
        <h2 className="font-semibold">{t('changePassword')}</h2>
        <Field label={t('newPassword')}>
          <input className="input" type="password" autoComplete="new-password" dir="ltr"
            value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <button className="btn btn-primary">{t('changePassword')}</button>
      </form>
    </div>
  )
}
