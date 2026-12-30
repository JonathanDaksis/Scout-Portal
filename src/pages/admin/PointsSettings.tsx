import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useT } from '../../i18n'
import type { DictKey } from '../../i18n/en'
import { api } from '../../lib/api'
import { optimistic } from '../../lib/optimistic'
import { confirmDialog } from '../../components/confirm'
import { keys, useCategories, useParameters } from '../../lib/queries'
import { Loading } from '../../components/ui'
import { toast, toastError } from '../../components/toast'
import { PlusIcon } from '../../components/icons'

interface Row {
  id?: string
  name_en: string
  name_ar: string
  value: number
  sort: number
  active: boolean
}

interface EditorProps {
  rows: Row[] | undefined
  table: 'parameters' | 'categories'
  valueField: 'points' | 'points_per_star'
  valueLabel: DictKey
  hint: DictKey
  addLabel: DictKey
  queryKey: readonly string[]
  allowNegative: boolean
}

export function ParametersAdmin() {
  const { data } = useParameters()
  return (
    <SettingsEditor table="parameters" valueField="points" valueLabel="points" hint="parametersHint" addLabel="addParameter"
      queryKey={keys.parameters} allowNegative
      rows={data?.map((p) => ({ id: p.id, name_en: p.name_en, name_ar: p.name_ar, value: p.points, sort: p.sort, active: p.active }))} />
  )
}

export function CategoriesAdmin() {
  const { data } = useCategories()
  return (
    <SettingsEditor table="categories" valueField="points_per_star" valueLabel="pointsPerStar" hint="ratingsHint"
      addLabel="addCategory" queryKey={keys.categories} allowNegative={false}
      rows={data?.map((c) => ({ id: c.id, name_en: c.name_en, name_ar: c.name_ar, value: c.points_per_star, sort: c.sort, active: c.active }))} />
  )
}

/** Whole-number field that lets you type a leading "-" (a number input drops it while it is still just "-"). */
function IntInput({ value, onChange, allowNegative, className }: {
  value: number; onChange: (v: number) => void; allowNegative: boolean; className?: string
}) {
  const [text, setText] = useState(String(value))
  useEffect(() => { if (Number(text) !== value) setText(String(value)) }, [value]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <input className={className} dir="ltr" inputMode={allowNegative ? 'text' : 'numeric'} value={text}
      onChange={(e) => {
        const s = e.target.value.replace(/[\u2212\u2013]/g, '-')
        if (!(allowNegative ? /^-?\d*$/ : /^\d*$/).test(s)) return
        setText(s)
        onChange(Number(s) || 0)
      }} />
  )
}

function SettingsEditor({ rows, table, valueField, valueLabel, hint, addLabel, queryKey, allowNegative }: EditorProps) {
  const { t } = useT()
  const qc = useQueryClient()
  const [draft, setDraft] = useState<Row[]>([])

  useEffect(() => { if (rows) setDraft(rows) }, [rows])
  if (!rows) return <Loading />

  const update = (i: number, patch: Partial<Row>) => setDraft(draft.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  const dirty = (r: Row, i: number) => !r.id || JSON.stringify(r) !== JSON.stringify(rows[i])

  type Item = { id: string; name_en: string; name_ar: string; sort: number; active: boolean } & Record<string, unknown>

  const save = async (r: Row) => {
    if (!r.name_en.trim() && !r.name_ar.trim()) return toast(t('name'), 'warning')
    const record = {
      name_en: r.name_en.trim() || r.name_ar.trim(), name_ar: r.name_ar.trim() || r.name_en.trim(),
      [valueField]: r.value, sort: r.sort, active: r.active,
    }
    if (r.id) {
      // Existing item: the list updates at once, the server follows in the background.
      toast(t('saved'))
      optimistic<Item>(qc, queryKey, (l) => l.map((x) => (x.id === r.id ? { ...x, ...record } : x)), () => api.patch(`/${table}/${r.id}`, record))
      return
    }
    try {
      await api.post(`/${table}`, record)
      qc.invalidateQueries({ queryKey })
      toast(t('saved'))
    } catch (err) { toastError(err) }
  }

  const remove = async (r: Row, i: number) => {
    if (!r.id) return setDraft(draft.filter((_, j) => j !== i))
    if (!(await confirmDialog({ title: r.name_en || r.name_ar, message: t('confirmDelete') }))) return
    // Already used in scores → the server deactivates it instead, so history keeps its name.
    let res: { deactivated?: boolean } = {}
    const ok = await optimistic<Item>(qc, queryKey, (l) => l.filter((x) => x.id !== r.id), async () => { res = await api.del<{ deactivated?: boolean }>(`/${table}/${r.id}`) })
    if (ok) toast(res.deactivated ? t('inUseDeactivated') : t('deleted'), res.deactivated ? 'warning' : 'info')
  }

  return (
    <>
      <p className="mb-4 text-sm text-slate-600">{t(hint)}</p>
      {/* Phone: one editable block per item, every action in view (no sideways scrolling) */}
      <ul className="stagger space-y-3 md:hidden">
        {draft.map((r, i) => (
          <li key={r.id ?? `new-${i}`} className={`card space-y-3 p-4 ${r.active ? '' : 'opacity-60'}`}>
            <div className="grid grid-cols-2 gap-2.5">
              <label><span className="label">{t('nameEn')}</span><input className="input" dir="ltr" value={r.name_en} onChange={(e) => update(i, { name_en: e.target.value })} /></label>
              <label><span className="label">{t('nameAr')}</span><input className="input" dir="rtl" value={r.name_ar} onChange={(e) => update(i, { name_ar: e.target.value })} /></label>
              <label><span className="label">{t(valueLabel)}</span><IntInput className="input" allowNegative={allowNegative} value={r.value} onChange={(value) => update(i, { value })} /></label>
              <label><span className="label">{t('order')}</span><input className="input" type="number" step={1} dir="ltr" value={r.sort} onChange={(e) => update(i, { sort: Math.trunc(Number(e.target.value)) })} /></label>
            </div>
            <label className="flex items-center justify-between gap-3 text-[15px]">
              {t('active')}
              <input type="checkbox" className="size-5" checked={r.active} onChange={(e) => update(i, { active: e.target.checked })} />
            </label>
            <div className="flex items-center justify-between gap-2 border-t pt-3" style={{ borderColor: 'var(--hairline)' }}>
              <button className="btn btn-ghost text-red-600" onClick={() => remove(r, i)}>{t('delete')}</button>
              <button className="btn btn-primary" disabled={!dirty(r, i)} onClick={() => save(r)}>{t('save')}</button>
            </div>
          </li>
        ))}
      </ul>

      <div className="card hidden overflow-x-auto md:block">
        <table className="table">
          <thead>
            <tr>
              <th>{t('nameEn')}</th><th>{t('nameAr')}</th><th className="w-28">{t(valueLabel)}</th>
              <th className="w-20">{t('order')}</th><th className="w-16">{t('active')}</th><th />
            </tr>
          </thead>
          <tbody className="stagger">
            {draft.map((r, i) => (
              <tr key={r.id ?? `new-${i}`} className={r.active ? '' : 'opacity-60'}>
                <td><input className="input min-w-32" dir="ltr" value={r.name_en} onChange={(e) => update(i, { name_en: e.target.value })} /></td>
                <td><input className="input min-w-32" dir="rtl" value={r.name_ar} onChange={(e) => update(i, { name_ar: e.target.value })} /></td>
                <td><IntInput className="input" allowNegative={allowNegative} value={r.value} onChange={(value) => update(i, { value })} /></td>
                <td><input className="input" type="number" step={1} dir="ltr" value={r.sort}
                  onChange={(e) => update(i, { sort: Math.trunc(Number(e.target.value)) })} /></td>
                <td className="text-center"><input type="checkbox" className="size-4" checked={r.active} onChange={(e) => update(i, { active: e.target.checked })} /></td>
                <td className="whitespace-nowrap text-end">
                  <div className="row-actions">
                  <button className="btn btn-primary btn-sm" disabled={!dirty(r, i)} onClick={() => save(r)}>{t('save')}</button>
                  <button className="btn btn-danger btn-sm" onClick={() => remove(r, i)}>{t('delete')}</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button className="btn btn-outline mt-3"
        onClick={() => setDraft([...draft, { name_en: '', name_ar: '', value: allowNegative ? 5 : 2, sort: draft.length + 1, active: true }])}>
        <PlusIcon size={16} />{t(addLabel)}
      </button>
    </>
  )
}
