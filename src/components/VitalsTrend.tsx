import { formatDate } from '../lib/format';
import type { SavedConsultation } from './ConsultationForm';

const WIDTH = 120;
const HEIGHT = 32;
const PAD = 4;

function Trend({ label, unit, points }: { label: string; unit: string; points: { date: string; value: number }[] }) {
  if (points.length < 2) return null;
  const values = points.map(p => p.value);
  const min = Math.min(...values);
  const range = Math.max(...values) - min || 1;
  const x = (i: number) => PAD + (i / (points.length - 1)) * (WIDTH - PAD * 2);
  const y = (value: number) => HEIGHT - PAD - ((value - min) / range) * (HEIGHT - PAD * 2);
  const last = points.length - 1;
  return (
    <div className="flex items-center gap-3">
      <div>
        <p className="text-12 text-text-muted">{label}</p>
        <p className="text-14 font-semibold">{values[last]} <span className="text-11 font-normal text-text-muted">{unit}</span></p>
      </div>
      <svg width={WIDTH} height={HEIGHT} role="img" className="overflow-visible text-accent"
        aria-label={`${label}: ${points.map(p => `${p.value} ${unit} on ${formatDate(p.date)}`).join(', ')}`}>
        <polyline points={values.map((v, i) => `${x(i)},${y(v)}`).join(' ')} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx={x(last)} cy={y(values[last])} r="4" fill="currentColor" className="stroke-surface" strokeWidth="2" />
        {points.map((p, i) => <circle key={i} cx={x(i)} cy={y(p.value)} r="8" fill="transparent"><title>{`${p.value} ${unit}, ${formatDate(p.date)}`}</title></circle>)}
      </svg>
    </div>
  );
}

/** Blood pressure and weight over the last ten visits that recorded them */
export default function VitalsTrend({ records }: { records: SavedConsultation[] }) {
  const visits = records.filter(r => r.vitals && (r.vitals.bp_systolic || r.vitals.weight_kg)).slice(0, 10).reverse();
  const series = (key: 'bp_systolic' | 'weight_kg') => visits.flatMap(r => (r.vitals?.[key] ? [{ date: r.date, value: r.vitals[key]! }] : []));
  const systolic = series('bp_systolic');
  const weight = series('weight_kg');
  if (systolic.length < 2 && weight.length < 2) return null;
  return (
    <div className="flex flex-wrap gap-x-8 gap-y-3 rounded-panel border border-border px-4 py-3">
      <Trend label="Systolic BP" unit="mmHg" points={systolic} />
      <Trend label="Weight" unit="kg" points={weight} />
    </div>
  );
}
