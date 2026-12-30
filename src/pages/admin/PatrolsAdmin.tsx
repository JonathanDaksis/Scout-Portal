import { useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useT } from '../../i18n'
import { api } from '../../lib/api'
import { optimistic } from '../../lib/optimistic'
import { confirmDialog } from '../../components/confirm'
import { keys, useChildren, usePatrols, useSections } from '../../lib/queries'
import type { Patrol, Section } from '../../lib/types'
import { toast, toastError } from '../../components/toast'

export default function PatrolsAdmin() {
  const { data: sections } = useSections()
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {(sections ?? []).map((s) => <SectionPatrols key={s.id} section={s} />)}
    </div>
  )
}

function SectionPatrols({ section }: { section: Section }) {
  const { t, pick } = useT()
  const qc = useQueryClient()
  const { data: patrols } = usePatrols()
  const { data: children } = useChildren()
  const [name, setName] = useState('')
  const list = (patrols ?? []).filter((p) => p.section_id === section.id)
  const count = (id: string) => (children ?? []).filter((c) => c.patrol_id === id && c.active).length
  const refresh = () => { qc.invalidateQueries({ queryKey: keys.patrols }); qc.invalidateQueries({ queryKey: keys.children }) }

  const add = async (e: FormEvent) => {
    e.preventDefault()
    try {
      await api.post('/patrols', { section_id: section.id, name: name.trim() })
      setName('')
      refresh()
      toast(t('toastPatrolAdded'))
    } catch (err) { toastError(err) }
  }
  const rename = async (p: Patrol) => {
    const next = prompt(t('patrolName'), p.name)?.trim()
    if (!next || next === p.name) return
    toast(t('toastPatrolRenamed'))
    optimistic<Patrol>(qc, keys.patrols, (l) => l.map((x) => (x.id === p.id ? { ...x, name: next } : x)), () => api.patch(`/patrols/${p.id}`, { name: next }))
  }
  const remove = async (p: Patrol) => {
    if (!(await confirmDialog({ title: p.name, message: t('confirmDelete') }))) return
    toast(t('toastPatrolDeleted'), 'info')
    optimistic<Patrol>(qc, keys.patrols, (l) => l.filter((x) => x.id !== p.id), () => api.del(`/patrols/${p.id}`), () => qc.invalidateQueries({ queryKey: keys.children }))
  }

  return (
    <div className="card p-4">
      <h2 className="mb-3 font-semibold">{pick(section)}</h2>
      <ul className="stagger mb-3 divide-y divide-black/[0.05]">
        {list.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-2 py-2">
            <span>{p.name} <span className="text-xs text-slate-400">({count(p.id)})</span></span>
            <span className="row-actions">
              <button className="btn btn-soft btn-sm" onClick={() => rename(p)}>{t('rename')}</button>
              <button className="btn btn-danger btn-sm" onClick={() => remove(p)}>{t('delete')}</button>
            </span>
          </li>
        ))}
      </ul>
      <form onSubmit={add} className="flex gap-2">
        <input className="input" placeholder={t('patrolName')} value={name} onChange={(e) => setName(e.target.value)} required />
        <button className="btn btn-primary shrink-0">{t('add')}</button>
      </form>
    </div>
  )
}
