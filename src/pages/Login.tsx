import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useT } from '../i18n'
import { useAuth } from '../lib/auth'
import { api, ApiError } from '../lib/api'
import { LangToggle, ThemeSwitch } from '../components/Layout'
import { Spinner } from '../components/ui'
import { toast } from '../components/toast'
import { BackIcon, CheckIcon } from '../components/icons'

type View = 'signIn' | 'register' | 'forgot'

export default function Login() {
  const { t } = useT()
  const [view, setView] = useState<View>('signIn')
  const [email, setEmail] = useState('')   // shared so it carries between views

  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden px-4 py-10">
      {/* Soft brand glow behind the card. */}
      <div aria-hidden className="pointer-events-none absolute -top-40 left-1/2 size-[36rem] -translate-x-1/2 rounded-full bg-brand-500/15 blur-3xl" />
      <div className="absolute end-4 top-4 flex items-center"><ThemeSwitch className="me-1" /><LangToggle /></div>

      <div className="stagger relative w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-3">
          <img src="/logo.png" alt="Al Karouz Scout" className="size-24 rounded-full shadow-lg shadow-brand-700/25" />
          <h1 className="text-[28px] font-bold tracking-tight">{t('appName')}</h1>
        </div>

        <div key={view} className="page-enter">
          {view === 'signIn' && <SignIn email={email} setEmail={setEmail} go={setView} />}
          {view === 'register' && <Register email={email} setEmail={setEmail} back={() => setView('signIn')} />}
          {view === 'forgot' && <Forgot email={email} back={() => setView('signIn')} />}
        </div>
      </div>
    </div>
  )
}

interface EmailProps { email: string; setEmail: (v: string) => void }

function ErrorNote({ children }: { children: ReactNode }) {
  return <p className="page-enter rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{children}</p>
}

function BackButton({ onClick }: { onClick: () => void }) {
  const { t } = useT()
  return (
    <button type="button" className="btn btn-ghost -ms-2 mb-1 px-2 py-1 text-sm" onClick={onClick}>
      <BackIcon size={16} className="rtl:-scale-x-100" />{t('backToSignIn')}
    </button>
  )
}

function SignIn({ email, setEmail, go }: EmailProps & { go: (v: View) => void }) {
  const { t } = useT()
  const { signIn } = useAuth()
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await signIn(email.trim(), password)
      toast(t('toastWelcome'))
    } catch (err) {
      setBusy(false)
      setAttempt((n) => n + 1)
      if (err instanceof ApiError && err.message === 'email_not_found') setError(t('emailNotFound'))
      else if (err instanceof ApiError && err.status === 401) setError(t('signInFailed'))
      else if (err instanceof ApiError && err.message === 'account_pending') setError(t('accountPending'))
      else if (err instanceof ApiError && err.status === 403) setError(t('accountDisabled'))
      else setError(err instanceof Error ? err.message : t('errorGeneric'))
    }
  }

  // The code goes to the email typed above, so there's nothing to re-enter on the next screen.
  const forgot = () => {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) {
      setError(t('enterEmailFirst'))
      document.querySelector<HTMLInputElement>('input[type="email"]')?.focus()
      return
    }
    go('forgot')
  }

  return (
    <>
      <form key={attempt} onSubmit={submit} className={`card space-y-4 p-6 ${attempt ? 'shake' : ''}`}>
        <label className="block">
          <span className="label">{t('email')}</span>
          <input className="input" type="email" autoComplete="email" required dir="ltr" autoFocus
            value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="block">
          <span className="mb-1.5 flex items-baseline justify-between">
            <span className="label mb-0">{t('password')}</span>
            <button type="button" onClick={forgot}
              className="rounded text-[13px] font-semibold text-brand-700 hover:underline">{t('forgotPassword')}</button>
          </span>
          <input className="input" type="password" autoComplete="current-password" required dir="ltr"
            value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && <ErrorNote>{error}</ErrorNote>}
        <button className="btn btn-primary w-full py-2.5" disabled={busy}>
          {busy ? <Spinner size={16} /> : t('signIn')}
        </button>
      </form>

      <div className="mt-5 flex flex-col items-center gap-2">
        <p className="text-sm text-slate-500">{t('noAccount')}</p>
        <button type="button" className="btn btn-outline w-full py-2.5" onClick={() => go('register')}>{t('requestAccount')}</button>
      </div>
    </>
  )
}

function Register({ email, setEmail, back }: EmailProps & { back: () => void }) {
  const { t, lang } = useT()
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (password.length < 8) return setError(t('passwordTooShort'))
    if (password !== confirm) return setError(t('passwordsDontMatch'))
    setBusy(true)
    try {
      await api.post('/auth/register', { full_name: name.trim(), email: email.trim(), password, language: lang })
      setSent(true)
    } catch (err) {
      setError(err instanceof ApiError && err.status === 409 ? t('emailTaken') : err instanceof Error ? err.message : t('errorGeneric'))
    } finally { setBusy(false) }
  }

  if (sent) {
    return (
      <div className="card flex flex-col items-center gap-3 p-6 text-center">
        <span className="check-pop flex size-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
          <CheckIcon size={24} />
        </span>
        <h2 className="text-lg font-semibold">{t('registerSentTitle')}</h2>
        <p className="text-sm text-slate-600">{t('registerSent', { name: name.trim().split(' ')[0] })}</p>
        <button type="button" className="btn btn-primary mt-2 w-full py-2.5" onClick={back}>{t('backToSignIn')}</button>
      </div>
    )
  }

  return (
    <form onSubmit={submit} className="card space-y-4 p-6">
      <div>
        <BackButton onClick={back} />
        <h2 className="text-lg font-semibold">{t('requestAccount')}</h2>
        <p className="mt-1 text-sm text-slate-500">{t('registerHint')}</p>
      </div>
      <label className="block">
        <span className="label">{t('fullName')}</span>
        <input className="input" autoComplete="name" required autoFocus value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="block">
        <span className="label">{t('email')}</span>
        <input className="input" type="email" autoComplete="email" required dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <label className="block">
        <span className="label">{t('password')}</span>
        <input className="input" type="password" autoComplete="new-password" required minLength={8} dir="ltr"
          value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      <label className="block">
        <span className="label">{t('confirmPassword')}</span>
        <input className="input" type="password" autoComplete="new-password" required dir="ltr"
          value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </label>
      {error && <ErrorNote>{error}</ErrorNote>}
      <button className="btn btn-primary w-full py-2.5" disabled={busy}>{busy ? <Spinner size={16} /> : t('sendRequest')}</button>
    </form>
  )
}

function Forgot({ email, back }: { email: string; back: () => void }) {
  const { t } = useT()
  const { refreshProfile } = useAuth()
  const [step, setStep] = useState<'sending' | 'failed' | 'code' | 'password'>('sending')
  const [wrongTries, setWrongTries] = useState(0)
  const started = useRef(false)
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const sendCode = async (resend = false) => {
    setError('')
    setBusy(true)
    try {
      await api.post('/auth/forgot', { email: email.trim() })
      if (resend) toast(t('codeResent'), 'info')
      setStep('code')
    } catch (err) {
      const m = err instanceof ApiError ? err.message : ''
      setError(m === 'email_not_configured' ? t('emailNotConfigured')
        : m === 'email_not_found' ? t('emailNotFound')
        : m === 'account_pending' ? t('accountPending')
        : m === 'account_disabled' ? t('accountDisabled')
        : err instanceof Error ? err.message : t('errorGeneric'))
      if (!resend) setStep('failed')
    } finally { setBusy(false) }
  }

  // Send the code as soon as this screen opens (once, even under StrictMode's double effects).
  useEffect(() => {
    if (started.current) return
    started.current = true
    sendCode()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const codeError = (err: unknown) => {
    const m = err instanceof ApiError ? err.message : ''
    return m === 'invalid_code' ? t('invalidCode')
      : m === 'too_many_attempts' ? t('tooManyAttempts')
      : err instanceof ApiError && err.status === 403 ? t('accountDisabled')
      : err instanceof Error ? err.message : t('errorGeneric')
  }

  // Step 1: check the code. Called by the button, or by itself once the 6th digit is typed.
  const verify = async (value = code) => {
    if (busy || value.length !== 6) return
    setError('')
    setBusy(true)
    try {
      await api.post('/auth/verify-code', { email: email.trim(), code: value })
      toast(t('codeVerified'))
      setStep('password')
    } catch (err) {
      setError(codeError(err))
      setWrongTries((n) => n + 1)
      setCode('')
    } finally { setBusy(false) }
  }

  // Step 2: set the new password (the server checks the code once more, then uses it up).
  const reset = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (password.length < 8) return setError(t('passwordTooShort'))
    if (password !== confirm) return setError(t('passwordsDontMatch'))
    setBusy(true)
    try {
      await api.post('/auth/reset', { email: email.trim(), code, password })
      await refreshProfile()
      toast(t('passwordReset'))
    } catch (err) {
      setBusy(false)
      const m = err instanceof ApiError ? err.message : ''
      if (m === 'invalid_code' || m === 'too_many_attempts') {  // expired meanwhile: back to the code step
        setCode('')
        setStep('code')
      }
      setError(codeError(err))
    }
  }

  if (step === 'sending' || step === 'failed') {
    return (
      <div className="card space-y-4 p-6">
        <div>
          <BackButton onClick={back} />
          <h2 className="text-lg font-semibold">{t('resetTitle')}</h2>
        </div>
        {step === 'sending' ? (
          <p className="flex items-center gap-2.5 text-sm text-slate-500" aria-live="polite">
            <Spinner size={16} /><span dir="auto">{t('sendingCode', { email: email.trim() })}</span>
          </p>
        ) : (
          <>
            {error && <ErrorNote>{error}</ErrorNote>}
            <button type="button" className="btn btn-primary w-full py-2.5" onClick={back}>{t('backToSignIn')}</button>
          </>
        )}
      </div>
    )
  }

  if (step === 'code') {
    return (
      <form key={wrongTries} onSubmit={(e) => { e.preventDefault(); verify() }}
        className={`card space-y-4 p-6 ${wrongTries ? 'shake' : ''}`}>
        <div>
          <BackButton onClick={back} />
          <h2 className="text-lg font-semibold">{t('enterCodeTitle')}</h2>
          <p className="mt-1 text-sm text-slate-500">{t('codeSent', { email: email.trim() })}</p>
        </div>
        <label className="block">
          <span className="label">{t('code')}</span>
          <input className="input text-center text-2xl font-semibold tracking-[0.5em] tabular-nums" inputMode="numeric"
            autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required autoFocus dir="ltr" placeholder="••••••"
            value={code} disabled={busy}
            onChange={(e) => {
              const v = e.target.value.replace(/\D/g, '').slice(0, 6)
              setCode(v)
              if (v.length === 6) verify(v)
            }} />
        </label>
        {error && <ErrorNote>{error}</ErrorNote>}
        <button className="btn btn-primary w-full py-2.5" disabled={busy || code.length !== 6}>
          {busy ? <Spinner size={16} /> : t('verifyCode')}
        </button>
        <button type="button" className="btn btn-soft w-full" disabled={busy} onClick={() => sendCode(true)}>{t('resendCode')}</button>
      </form>
    )
  }

  return (
    <form onSubmit={reset} className="card space-y-4 p-6">
      <div>
        <BackButton onClick={back} />
        <p className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
          <span className="check-pop inline-flex"><CheckIcon size={14} /></span>{t('codeVerified')}
        </p>
        <h2 className="text-lg font-semibold">{t('chooseNewPassword')}</h2>
      </div>
      <label className="block">
        <span className="label">{t('newPassword')}</span>
        <input className="input" type="password" autoComplete="new-password" required minLength={8} dir="ltr" autoFocus
          value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      <label className="block">
        <span className="label">{t('confirmPassword')}</span>
        <input className="input" type="password" autoComplete="new-password" required dir="ltr"
          value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </label>
      {error && <ErrorNote>{error}</ErrorNote>}
      <button className="btn btn-primary w-full py-2.5" disabled={busy}>{busy ? <Spinner size={16} /> : t('resetPasswordBtn')}</button>
    </form>
  )
}