import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { useT } from '../i18n'
import { api } from '../lib/api'
import { keys, useMeetings, useProfileNames, useSections } from '../lib/queries'
import type { Meeting } from '../lib/types'
import { Empty, Field, Loading, Modal, PageHeader, SectionTabs } from '../components/ui'
import { PastSeasonNotice, SeasonSelect } from '../components/SeasonSelect'
import { toast, toastError } from '../components/toast'
import { CalendarIcon, ChevronIcon, PlusIcon } from '../components/icons'

export const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export default function Meetings() {
  const { t, pick, fmtDate } = useT()
  const [seasonId, setSeasonId] = useState<string>()
  const [sectionId, setSectionId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const { data: sections } = useSections()
  const { data: meetings, isLoading } = useMeetings(seasonId)
  const names = useProfileNames()

  const sectionName = new Map((sections ?? []).map((s) => [s.id, pick(s)]))
  const list = (meetings ?? []).filter((m) => !sectionId || m.section_id === sectionId)

  return (
    <>
      <PageHeader title={t('meetingsTitle')}>
        <SeasonSelect value={seasonId} onChange={setSeasonId} />
        <button className="btn btn-primary" onClick={() => setCreating(true)}><PlusIcon size={16} />{t('newMeeting')}</button>
      </PageHeader>
      <PastSeasonNotice seasonId={seasonId} />
      {sections && <div className="mb-4"><SectionTabs sections={sections} value={sectionId} onChange={setSectionId} allowAll /></div>}

      {isLoading || !seasonId ? <Loading /> : list.length === 0 ? <Empty /> : (
        <ul key={sectionId ?? 'all'} className="stagger grid grid-cols-1 gap-2 sm:grid-cols-2">
          {list.map((m) => (
            <li key={m.id}>
              <Link to={`/meetings/${m.id}`} className="card flex items-center gap-3 p-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700"><CalendarIcon size={20} /></span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{fmtDate(m.date)}{m.title && <span className="font-normal text-slate-600"> · {m.title}</span>}</p>
                  <p className="text-sm text-slate-500">{sectionName.get(m.section_id)} · {names.get(m.created_by)}</p>
                </div>
                <ChevronIcon size={18} className="shrink-0 text-slate-300 rtl:-scale-x-100" />
              </Link>
            </li>
          ))}
        </ul>
      )}

      {creating && sections && (
        <NewMeetingModal defaultSection={sectionId ?? sections[0]?.id} onClose={() => setCreating(false)} />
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
