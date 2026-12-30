import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { useT } from '../i18n'
import { api } from '../lib/api'
import { keys, useDefaultSectionId, useMeetings, useProfileNames, useSections } from '../lib/queries'
import type { Meeting } from '../lib/types'
import { Empty, Field, HERO_BTN, Hero, HeroStat, HeroSwitch, Loading, Modal } from '../components/ui'
import { PastSeasonNotice, SeasonSelect } from '../components/SeasonSelect'
import { toast, toastError } from '../components/toast'
import { ChevronIcon, PlusIcon } from '../components/icons'

export const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export default function Meetings() {
  const { t, lang } = useT()
  const locale = lang === 'ar' ? 'ar-LB' : 'en-GB'
  const [seasonId, setSeasonId] = useState<string>()
  const [sectionId, setSectionId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const { data: sections } = useSections()
  const { data: meetings, isLoading } = useMeetings(seasonId)
  const names = useProfileNames()

  const defaultSection = useDefaultSectionId()
  const activeSection = sectionId ?? defaultSection
  const list = (meetings ?? []).filter((m) => m.section_id === activeSection)

  return (
    <>
      <Hero title={t('meetingsTitle')}
        switcher={sections && <HeroSwitch sections={sections} value={activeSection} onChange={setSectionId} />}
        action={<button className={HERO_BTN} onClick={() => setCreating(true)}><PlusIcon size={18} />{t('newMeeting')}</button>}>
        <dl className="mt-5 grid grid-cols-2 gap-3">
          <HeroStat label={t('statMeetings')} value={list.length} />
          <HeroStat label={t('latestMeeting')} value={list[0] ? new Date(list[0].date + 'T00:00').toLocaleDateString(locale, { day: 'numeric', month: 'short' }) : '—'} />
        </dl>
      </Hero>
      <div className="mb-4 flex flex-wrap items-center gap-2"><SeasonSelect value={seasonId} onChange={setSeasonId} /></div>
      <PastSeasonNotice seasonId={seasonId} />

      {isLoading || !seasonId ? <Loading /> : list.length === 0 ? <Empty /> : (
        <ul key={activeSection ?? ''} className="stagger card list overflow-hidden">
          {list.map((m) => {
            const d = new Date(m.date + 'T00:00')
            return (
              <li key={m.id}>
                <Link to={`/meetings/${m.id}`} className="row min-h-16">
                  <span className="flex size-11 shrink-0 flex-col items-center justify-center rounded-xl bg-brand-600/10 text-brand-700" aria-hidden>
                    <span className="text-[17px] leading-none font-bold tabular-nums">{d.getDate()}</span>
                    <span className="mt-0.5 text-[10px] leading-none font-semibold uppercase">{d.toLocaleDateString(locale, { month: 'short' })}</span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[17px] font-semibold">{m.title || d.toLocaleDateString(locale, { weekday: 'long' })}</span>
                    <span className="block truncate text-[13px] text-slate-500">{d.toLocaleDateString(locale, { weekday: 'long' })} · {names.get(m.created_by)}</span>
                  </span>
                  <ChevronIcon size={16} className="shrink-0 text-slate-400 rtl:-scale-x-100" />
                </Link>
              </li>
            )
          })}
        </ul>
      )}

      {creating && sections && (
        <NewMeetingModal defaultSection={activeSection ?? sections[0]?.id} onClose={() => setCreating(false)} />
      )}
    </>
  )
}

export function NewMeetingModal({ defaultSection, onClose }: { defaultSection: string | undefined; onClose: () => void }) {
  const { t, pick } = useT()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { data: sections } = useSections()
  const [sectionId, setSectionId] = useState(defaultSection ?? '')
  const [date, setDate] = useState(today())
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      const meeting = await api.post<Meeting>('/meetings', { section_id: sectionId, date, title: title.trim() || null })
      qc.invalidateQueries({ queryKey: keys.meetings })
      navigate(`/meetings/${meeting.id}`)
      toast(t('toastMeetingCreated'))
    } catch (err) { toastError(err); setBusy(false) }
  }

  return (
    <Modal title={t('newMeeting')} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label={t('section')}>
          <select className="input" value={sectionId} onChange={(e) => setSectionId(e.target.value)} required>
            {(sections ?? []).map((s) => <option key={s.id} value={s.id}>{pick(s)}</option>)}
          </select>
        </Field>
        <Field label={t('date')}>
          <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </Field>
        <Field label={t('title')}>
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <button className="btn btn-primary w-full" disabled={busy || !sectionId}>{t('createMeeting')}</button>
      </form>
    </Modal>
  )
}
