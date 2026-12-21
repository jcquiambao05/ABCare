import type { ConsultationRecord, Patient, PatientMedicalHistory, Prescription, Procedure } from '../types/index';
import { ageOf, EMPTY, escapeHtml, formatDate, formatDateTime, formatPhone, localDay } from './format';
import { FAMILY_LABELS, PAST_MEDICAL_LABELS, positiveFindings, SOCIAL_LABELS } from './medical';

export interface PrintOptions {
  sections: { general: boolean; history: boolean; consultations: boolean; procedures: boolean; prescriptions: boolean };
  dateFrom: string;
  dateTo: string;
  consultationStatus: 'all' | 'reviewed' | 'pending';
}

export function procedureName(p: Procedure): string {
  if (p.procedure_type === 'custom') return p.custom_type || 'Custom procedure';
  const name = { eye_exam: 'Eye exam', xray: 'X-ray', checkup: 'Check-up', neuro: 'Neuro consult' }[p.procedure_type];
  return name ?? p.procedure_type.charAt(0).toUpperCase() + p.procedure_type.slice(1);
}

const text = (value: unknown) => escapeHtml(value || EMPTY).replace(/\n/g, '<br>');
const field = (label: string, value: unknown, wide = false) =>
  `<div${wide ? ' class="wide"' : ''}><dt>${label}</dt><dd>${text(value)}</dd></div>`;
const table = (heads: string[], rows: unknown[][]) =>
  `<table><thead><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${
    rows.map(r => `<tr>${r.map(c => `<td>${text(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

/** The page sent to the printer. Everything typed by a person is escaped. */
export function patientRecordHtml(data: {
  patient: Patient;
  history: PatientMedicalHistory | null;
  consultations: ConsultationRecord[];
  procedures: Procedure[];
  prescriptions: Prescription[];
}, { sections, dateFrom, dateTo, consultationStatus }: PrintOptions): string {
  const { patient, history, procedures, prescriptions } = data;
  const age = ageOf(patient);
  const consultations = data.consultations.filter(r => {
    const day = localDay(r.date);
    return (!dateFrom || day >= dateFrom) && (!dateTo || day <= dateTo)
      && (consultationStatus === 'all' || r.reviewed === (consultationStatus === 'reviewed'));
  });
  const filter = [
    (dateFrom || dateTo) && `${dateFrom ? formatDate(dateFrom) : 'Start'} to ${dateTo ? formatDate(dateTo) : 'today'}`,
    consultationStatus !== 'all' && `${consultationStatus} consultations only`,
  ].filter(Boolean).join(', ');
  const findings = (section: Record<string, any> | undefined, labels: Record<string, string>) =>
    positiveFindings(section, labels).map(f => (f.notes ? `${f.label} (${f.notes})` : f.label)).join(', ') || 'None reported';

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Patient record, ${escapeHtml(patient.full_name)}</title><style>
  body { font: 12px/1.5 "Inter Variable", system-ui, sans-serif; color: #0F172A; margin: 24px; }
  header { border-bottom: 1px solid #E2E8F0; padding-bottom: 8px; margin-bottom: 16px; color: #475569; }
  h1 { font-size: 20px; margin: 0; }
  h2 { font-size: 14px; margin: 20px 0 8px; padding-bottom: 4px; border-bottom: 1px solid #E2E8F0; }
  dl { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 24px; margin: 0; }
  dt { font-size: 11px; color: #475569; } dd { margin: 0; font-weight: 500; } .wide { grid-column: 1 / -1; }
  table { width: 100%; border-collapse: collapse; } th, td { border: 1px solid #E2E8F0; padding: 6px 8px; text-align: left; vertical-align: top; }
  th { font-weight: 600; background: #F8FAFC; } tr { break-inside: avoid; }
</style></head><body>
<header>ABCare Clinic · Printed ${escapeHtml(formatDateTime(new Date()))}${filter ? ` · ${escapeHtml(filter)}` : ''}</header>
<h1>${escapeHtml(patient.full_name)}</h1>
<p>${escapeHtml([age !== null && `${age} yrs`, patient.gender, patient.civil_status].filter(Boolean).join(' · '))}${patient.verified_by_doctor ? ' · Verified by doctor' : ''}</p>
${sections.general ? `<h2>General data</h2><dl>
  ${field('Date of birth', formatDate(patient.date_of_birth))}${field('Contact number', formatPhone(patient.contact_number))}
  ${field('Occupation', patient.occupation)}${field('Referred by', patient.referred_by)}${field('Address', patient.address, true)}</dl>` : ''}
${sections.history && history ? `<h2>Medical history</h2><dl>
  ${field('Past medical history', findings(history.past_medical, PAST_MEDICAL_LABELS), true)}
  ${field('Personal and social history', findings(history.personal_social_history, SOCIAL_LABELS))}
  ${field('Family history', findings(history.family_history, FAMILY_LABELS))}
  ${field('Maintenance medications', history.maintenance_medications_text)}${field('Travel history', history.travel_history)}</dl>` : ''}
${sections.consultations ? `<h2>Consultations (${consultations.length})</h2>${consultations.length
    ? table(['Date', 'Subjective and clinical findings', 'Assessment and plan', 'Status'], consultations.map(r =>
      [formatDate(r.date), r.subjective_clinical_findings, r.assessment_plan, r.reviewed ? `Reviewed ${formatDate(r.marked_at)}` : 'Pending review']))
    : '<p>No consultations match.</p>'}` : ''}
${sections.procedures && procedures.length ? `<h2>Procedures (${procedures.length})</h2>${table(['Date', 'Procedure', 'Description', 'Consent'],
    procedures.map(p => [formatDate(p.created_at), procedureName(p), p.description, p.signature_path ? 'Signed' : 'No signature']))}` : ''}
${sections.prescriptions && prescriptions.length ? `<h2>Prescriptions (${prescriptions.length})</h2>${table(['Date', 'Medicine', 'Quantity', 'Remarks'],
    prescriptions.map(p => [formatDate(p.created_at), p.medication_name, p.dosage, p.instructions]))}` : ''}
</body></html>`;
}

/** Opens the print window. Call it straight from a click, or the browser blocks the window. */
export function printPage(html: string | Promise<string>): void {
  const w = window.open('', '_blank', 'width=800,height=900');
  if (!w) throw new Error('The browser blocked the print window. Allow pop-ups for this site.');
  Promise.resolve(html).then(page => {
    w.document.write(page);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 300);
  }).catch(() => w.close());
}
