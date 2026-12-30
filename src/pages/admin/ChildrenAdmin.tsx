import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { useT } from '../../i18n'
import { api } from '../../lib/api'
import { optimistic } from '../../lib/optimistic'
import { confirmDialog } from '../../components/confirm'
import { invalidateScores, keys, useChildren, usePatrols, useSections } from '../../lib/queries'
import { parseChildrenCsv } from '../../lib/csv'
import { CHILD_INFO_FIELDS, type Child, type ChildInfoField } from '../../lib/types'
import type { DictKey } from '../../i18n/en'
import { Empty, Field, Loading, Modal, SectionTabs } from '../../components/ui'
import { toast, toastError } from '../../components/toast'
import { ChevronIcon, PlusIcon } from '../../components/icons'

export default function ChildrenAdmin() {
  const { t, pick } = useT()
  const qc = useQueryClient()
  const { data: children, isLoading } = useChildren()
  const { data: sections } = useSections()
  const { data: patrols } = usePatrols()
  const [sectionId, setSectionId] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [showInactive, setShowInactive] = useState(false)
  const [editing, setEditing] = useState<Partial<Child> | null>(null)
  const [importing, setImporting] = useState(false)
  const [actingId, setActing] = useState<string | null>(null)

  const acting = (children ?? []).find((c) => c.id === actingId) ?? null
  const sectionName = new Map((sections ?? []).map((s) => [s.id, pick(s)]))
  const patrolName = new Map((patrols ?? []).map((p) => [p.id, p.name]))
  const hasPatrols = (patrols?.length ?? 0) > 0
  const q = search.trim().toLowerCase()
  const list = (children ?? []).filter((c) =>
    (showInactive || c.active) && (!sectionId || c.section_id === sectionId) &&
    (!q || c.full_name.toLowerCase().includes(q)))

  const refresh = () => { qc.invalidateQueries({ queryKey: keys.children }); invalidateScores(qc) }

  // Changes show at once; the server is told in the background and the change is undone if it fails.
  const setActive = (c: Child, active: boolean) => {
    toast(t(active ? 'toastScoutReactivated' : 'toastScoutDeactivated'), active ? 'ok' : 'info')
    optimistic<Child>(qc, keys.children, (l) => l.map((x) => (x.id === c.id ? { ...x, active } : x)),
      () => api.patch(`/children/${c.id}`, { active }), () => invalidateScores(qc))
  }
  const remove = async (c: Child) => {
    if (!(await confirmDialog({ title: c.full_name, message: t('deleteScoutConfirm') }))) return
    setActing(null)
    toast(t('deleted'), 'info')
    optimistic<Child>(qc, keys.children, (l) => l.filter((x) => x.id !== c.id), () => api.del(`/children/${c.id}`), () => invalidateScores(qc))
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <button className="btn btn-primary" onClick={() => setEditing({ section_id: sectionId ?? sections?.[0]?.id, active: true })}><PlusIcon size={16} />{t('addChild')}</button>
        <button className="btn btn-outline" onClick={() => setImporting(true)}>{t('importCsv')}</button>
        {sections && <SectionTabs sections={sections} value={sectionId} onChange={setSectionId} allowAll />}
        <input className="input max-w-xs" placeholder={t('search')} value={search} onChange={(e) => setSearch(e.target.value)} />
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} /> {t('showInactive')}
        </label>
      </div>

      {isLoading ? <Loading /> : list.length === 0 ? <Empty /> : (
        <>
        <div className="card hidden overflow-x-auto md:block">
          <table className="table">
            <thead><tr><th>{t('name')}</th><th>{t('section')}</th>{hasPatrols && <th>{t('patrol')}</th>}<th>{t('phone')}</th><th /></tr></thead>
            <tbody className="stagger">
              {list.map((c) => (
                <tr key={c.id} className={c.active ? '' : 'text-slate-400'}>
                  <td><Link to={`/children/${c.id}`} className="font-medium hover:underline">{c.full_name}</Link></td>
                  <td>{sectionName.get(c.section_id)}</td>
                  {hasPatrols && <td>{c.patrol_id ? patrolName.get(c.patrol_id) : ''}</td>}
                  <td dir="ltr" className="text-start">{c.phone}</td>
                  <td className="whitespace-nowrap text-end">
                    <div className="row-actions">
                    <button className="btn btn-soft btn-sm" onClick={() => setEditing(c)}>{t('edit')}</button>
                    <button className="btn btn-soft btn-sm" onClick={() => setActive(c, !c.active)}>{c.active ? t('deactivate') : t('reactivate')}</button>
                    {!c.active && <button className="btn btn-danger btn-sm" onClick={() => remove(c)}>{t('delete')}</button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Phone: one row per scout; tap for Edit / Deactivate / Delete */}
        <ul className="stagger card list overflow-hidden md:hidden">
          {list.map((c) => (
            <li key={c.id}>
              <button type="button" className={`row min-h-16 w-full text-start ${c.active ? '' : 'opacity-60'}`} onClick={() => setActing(c.id)}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[16px] font-medium">{c.full_name}</span>
                  <span className="block truncate text-[13px] text-slate-500">{sectionName.get(c.section_id)}{c.patrol_id && ` · ${patrolName.get(c.patrol_id)}`}</span>
                </span>
                {!c.active && <span className="chip bg-slate-100 text-slate-600">{t('inactive')}</span>}
                <ChevronIcon size={16} className="shrink-0 text-slate-400 rtl:-scale-x-100" />
              </button>
            </li>
          ))}
        </ul>
        </>
      )}

      {acting && (
        <Modal title={acting.full_name} onClose={() => setActing(null)}>
          <div className="pb-2">
            <ul className="list overflow-hidden rounded-[14px] bg-slate-50">
              <li><button className="row w-full text-start" onClick={() => { setActing(null); setEditing(acting) }}><span className="flex-1">{t('edit')}</span></button></li>
              <li><Link to={`/children/${acting.id}`} className="row" onClick={() => setActing(null)}><span className="flex-1">{t('childrenTitle')}</span><ChevronIcon size={16} className="text-slate-400 rtl:-scale-x-100" /></Link></li>
              <li><button className="row w-full text-start" onClick={() => { setActive(acting, !acting.active); setActing(null) }}>
                <span className={`flex-1 ${acting.active ? 'text-red-600' : ''}`}>{acting.active ? t('deactivate') : t('reactivate')}</span></button></li>
              {!acting.active && <li><button className="row w-full text-start text-red-600" onClick={() => remove(acting)}><span className="flex-1">{t('deleteScout')}</span></button></li>}
            </ul>
            {acting.active && <p className="mt-1.5 px-1 text-[12px] text-slate-500">{t('deleteNeedsInactive')}</p>}
          </div>
        </Modal>
      )}

      {editing && <ChildModal child={editing} onClose={() => setEditing(null)} onSaved={refresh} />}
      {importing && <ImportModal onClose={() => setImporting(false)} />}
    </>
  )
}

type InfoForm = Record<ChildInfoField, string>

export function ChildModal({ child, onClose, onSaved }: { child: Partial<Child>; onClose: () => void; onSaved: () => void }) {
  const { t, pick } = useT()
  const { data: sections } = useSections()
  const { data: patrols } = usePatrols()
  const [form, setForm] = useState({
    full_name: child.full_name ?? '', section_id: child.section_id ?? '', patrol_id: child.patrol_id ?? '', phone: child.phone ?? '',
  })
  const [info, setInfo] = useState<InfoForm>(() =>
    Object.fromEntries(CHILD_INFO_FIELDS.map((f) => [f, String(child[f] ?? '')])) as InfoForm)
  const [busy, setBusy] = useState(false)
  const sectionPatrols = (patrols ?? []).filter((p) => p.section_id === form.section_id)
  const infoInput = (field: ChildInfoField, label: DictKey, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <Field label={t(label)}>
      <input className="input" value={info[field]} onChange={(e) => setInfo({ ...info, [field]: e.target.value })} {...props} />
    </Field>
  )

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    const row = {
      full_name: form.full_name.trim(), section_id: form.section_id, patrol_id: form.patrol_id || null, phone: form.phone.trim() || null,
      ...Object.fromEntries(CHILD_INFO_FIELDS.map((f) => [f, info[f].trim() || null])),
    }
    try {
      if (child.id) await api.patch(`/children/${child.id}`, row)
      else await api.post('/children', row)
      onSaved()
      toast(t(child.id ? 'toastScoutUpdated' : 'toastScoutAdded'))
      onClose()
    } catch (err) { toastError(err); setBusy(false) }
  }

  return (
    <Modal title={child.id ? t('editChild') : t('addChild')} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label={t('name')}>
          <input className="input" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} required autoFocus />
        </Field>
        {infoInput('full_name_ar', 'nameArabic', { dir: 'rtl', lang: 'ar' })}
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('section')}>
            <select className="input" value={form.section_id} required
              onChange={(e) => setForm({ ...form, section_id: e.target.value, patrol_id: '' })}>
              {(sections ?? []).map((s) => <option key={s.id} value={s.id}>{pick(s)}</option>)}
            </select>
          </Field>
          {(sectionPatrols.length > 0 || form.patrol_id) && <Field label={t('patrol')}>
            <select className="input" value={form.patrol_id} onChange={(e) => setForm({ ...form, patrol_id: e.target.value })}>
              <option value="">{t('noPatrol')}</option>
              {sectionPatrols.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>}
          <Field label={t('gender')}>
            <select className="input" value={info.gender} onChange={(e) => setInfo({ ...info, gender: e.target.value })}>
              <option value="">—</option>
              <option value="male">{t('male')}</option>
              <option value="female">{t('female')}</option>
            </select>
          </Field>
          {infoInput('birthdate', 'birthdate', { type: 'date' })}
          {infoInput('grade', 'grade', { placeholder: '8th' })}
          <Field label={t('phone')}>
            <input className="input" type="tel" dir="ltr" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </Field>
        </div>
        {infoInput('email', 'email', { type: 'email', dir: 'ltr' })}
        {infoInput('school', 'school')}
        <div className="grid grid-cols-2 gap-3">
          {infoInput('education_type', 'educationType')}
          {infoInput('school_weekend', 'schoolWeekend')}
        </div>
        {infoInput('address', 'address')}
        {infoInput('confession_father', 'confessionFather')}
        <button className="btn btn-primary w-full" disabled={busy}>{t('save')}</button>
      </form>
    </Modal>
  )
}
function ImportModal({ onClose }: { onClose: () => void }) {
  const { t } = useT()
  const qc = useQueryClient()
  const { data: sections } = useSections()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)

  const findSection = (name: string) => {
    const n = name.trim().toLowerCase()
    return sections?.find((s) => [s.code, s.name_en, s.name_ar].some((x) => x.toLowerCase() === n))
  }

  const { rows, errors } = parseChildrenCsv(text)
  const sectionErrors = rows
    .map((r, i) => (findSection(r.section) ? null : t('unknownSection', { line: i + 1, section: r.section })))
    .filter(Boolean) as string[]
  const allErrors = [...errors, ...sectionErrors]

  const onFile = async (file: File | undefined) => { if (file) setText(await file.text()) }

  const runImport = async () => {
    setBusy(true)
    try {
      // The server creates any patrols that don't exist yet.
      const payload = rows.map((r) => ({
        full_name: r.full_name, section_id: findSection(r.section)!.id, patrol: r.patrol, phone: r.phone,
      }))
      const { imported } = await api.post<{ imported: number }>('/children/import', { rows: payload })
      qc.invalidateQueries({ queryKey: keys.children })
      qc.invalidateQueries({ queryKey: keys.patrols })
      invalidateScores(qc)
      toast(t('importDone', { n: imported }))
      onClose()
    } catch (err) { toastError(err); setBusy(false) }
  }

  return (
    <Modal title={t('importCsv')} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-slate-600">{t('importHint')}</p>
        <input type="file" accept=".csv,text/csv,text/plain" onChange={(e) => onFile(e.target.files?.[0])} className="text-sm" />
        <textarea className="input h-40 font-mono text-xs" dir="auto" value={text} onChange={(e) => setText(e.target.value)}
          placeholder={'Name,Section,Patrol,Phone\nAli Hassan,Ashbal,Lions,70123456'} />
        {allErrors.length > 0 && (
          <ul className="max-h-32 overflow-auto rounded-lg bg-red-50 p-3 text-xs text-red-700">
            {allErrors.map((e) => <li key={e}>{e}</li>)}
          </ul>
        )}
        <button className="btn btn-primary w-full" disabled={busy || !rows.length || allErrors.length > 0} onClick={runImport}>
          {t('importButton', { n: rows.length })}
        </button>
      </div>
    </Modal>
  )
}
