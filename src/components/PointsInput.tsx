import { useT } from '../i18n'

/**
 * Signed points input that works on phone keypads (which often have no minus key):
 * a + / − toggle plus a positive amount.
 */
export function PointsInput({ value, onChange, quick = [1, 2, 5, 10] }: {
  value: number; onChange: (v: number) => void; quick?: number[]
}) {
  const { t } = useT()
  const negative = value < 0
  const amount = Math.abs(value)
  const setSign = (neg: boolean) => onChange(neg ? -amount : amount)
  const setAmount = (n: number) => onChange(negative ? -n : n)

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <div className="inline-flex shrink-0 overflow-hidden rounded-lg border border-slate-300" dir="ltr">
          <button type="button" onClick={() => setSign(false)} aria-pressed={!negative}
            className={`px-3.5 text-lg font-bold ${!negative ? 'bg-emerald-600 text-on-accent' : 'bg-white text-slate-500'}`}>+</button>
          <button type="button" onClick={() => setSign(true)} aria-pressed={negative}
            className={`px-3.5 text-lg font-bold ${negative ? 'bg-red-600 text-on-accent' : 'bg-white text-slate-500'}`}>−</button>
        </div>
        <input className="input text-center text-lg font-semibold" type="number" inputMode="numeric" min={1} step={1}
          aria-label={t('points')} dir="ltr"
          value={amount || ''} onChange={(e) => setAmount(Math.max(0, Math.floor(Number(e.target.value) || 0)))} />
      </div>
      {quick.length > 0 && (
        <div className="flex gap-2" dir="ltr">
          {quick.map((n) => (
            <button key={n} type="button" onClick={() => setAmount(n)}
              className={`btn btn-outline flex-1 py-1.5 ${amount === n ? 'border-brand-600 text-brand-700' : ''}`}>{n}</button>
          ))}
        </div>
      )}
    </div>
  )
}
