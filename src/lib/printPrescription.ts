import type { Patient, Prescription } from '../types/index';
import { ageOf, escapeHtml, formatDate } from './format';
import { logoSvg } from './logo';

/** From the CLINIC_ and DOCTOR_ settings in .env. An empty value prints as a blank line to fill in by hand. */
export interface ClinicDetails {
  address: string;
  phone: string;
  doctorName: string;
  prcNumber: string;
  ptrNumber: string;
  s2Number: string;
}

const text = (value: unknown) => escapeHtml(value || '').replace(/\n/g, '<br>');
const field = (label: string, value: unknown, className = '') => `<div class="${className}"><span>${label}</span><b>${text(value)}</b></div>`;
const line = (label: string, value: string) => `<p><span>${label}</span><b>${text(value)}</b></p>`;

export type PrintedPatient = Pick<Patient, 'full_name'> & Partial<Pick<Patient, 'age' | 'date_of_birth' | 'gender' | 'address'>>;

/** One A5 page in the layout of the clinic's paper form, in the app's colors. Everything typed by a person is escaped. */
export function prescriptionHtml(patient: PrintedPatient, medicines: Prescription[], clinic: ClinicDetails): string {
  const age = ageOf(patient);
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Prescription, ${escapeHtml(patient.full_name)}</title><style>
  @page { size: A5; margin: 9mm; }
  * { box-sizing: border-box; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
  body { font: 11px/1.4 Arial, Helvetica, sans-serif; color: #0F172A; margin: 0 auto; max-width: 130mm; }
  .banner { display: flex; align-items: center; justify-content: center; gap: 10px; }
  .banner svg { width: 54px; height: 55px; color: #047857; }
  .banner h1 { margin: 0; font: 900 20px/1.15 "Arial Black", Arial, sans-serif; letter-spacing: .1em; }
  .banner h1 span { display: block; } .banner h1 span:first-child { border-bottom: 2px solid #047857; }
  .tagline { margin: 3px 0 8px; text-align: center; font-weight: 700; font-size: 10px; }
  h2 { margin: 0 0 4px; padding-bottom: 2px; border-bottom: 1px solid #CBD5E1; color: #065F46; font-size: 12px; letter-spacing: .04em; }
  .fields { display: grid; grid-template-columns: 3fr 1.3fr 1.3fr; gap: 5px; }
  .fields span { display: block; font-size: 9px; } .fields b { display: block; min-height: 20px; padding: 3px 5px; background: #F1F5F9; font-weight: 600; }
  .wide { grid-column: 1 / -1; }
  .title { margin: 12px 0 6px; text-align: center; color: #0F172A; font-size: 15px; font-weight: 900; letter-spacing: .08em; }
  .body { position: relative; min-height: 96mm; }
  .watermark { position: absolute; left: 50%; top: 50%; width: 62mm; height: 70mm; transform: translate(-50%, -50%); color: #047857; opacity: .09; }
  .rx { font: 700 26px/1 "Times New Roman", serif; margin: 0 0 4px; }
  table { position: relative; width: calc(100% - 1px); table-layout: fixed; border-collapse: collapse; }
  th:nth-child(1) { width: 36%; } th:nth-child(2) { width: 22%; }
  th, td { border: 1px solid #94A3B8; padding: 5px 6px; text-align: left; vertical-align: top; overflow-wrap: break-word; }
  th { background: #D1FAE5; color: #065F46; text-align: center; font-size: 10px; letter-spacing: .04em; } tr { break-inside: avoid; }
  footer { display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; margin-top: 12px; break-inside: avoid; }
  footer > div { flex: 1; } footer p { display: flex; gap: 4px; margin: 4px 0 0; font-size: 10px; }
  footer p span { white-space: nowrap; } footer p b { flex: 1; min-height: 14px; border-bottom: 1px solid #111; font-weight: 600; }
  .sign { margin-top: 26px; border-top: 1px solid #111; text-align: center; font-size: 10px; }
</style></head><body>
<div class="banner">${logoSvg('logo')}<h1><span>ABC MD MEDICAL</span><span>CLINIC - PHARMACY</span></h1></div>
<p class="tagline">YOUR ABC OF HEALTH STARTS WITH US</p>
<h2>GENERAL DATA</h2>
<div class="fields">
  ${field("Patient's Name:", patient.full_name)}${field('Age/Gender:', [age, patient.gender].filter(v => v !== null && v !== undefined && v !== '').join(' / '))}${field('Date:', formatDate(medicines[0].created_at))}
  ${field('Address:', patient.address, 'wide')}
</div>
<p class="title">PRESCRIPTION</p>
<div class="body">${logoSvg('watermark')}
  <p class="rx">&#8478;</p>
  <table><thead><tr><th>MEDICINE</th><th>QUANTITY</th><th>REMARKS</th></tr></thead><tbody>${medicines.map(m =>
    `<tr><td><b>${text(m.medication_name)}</b></td><td>${text(m.dosage)}</td><td>${text([m.frequency, m.duration, m.instructions].filter(Boolean).join('. '))}</td></tr>`).join('')}</tbody></table>
</div>
<footer>
  <div>${line('Clinic address:', clinic.address)}${line('Contact number:', clinic.phone)}</div>
  <div><div class="sign">Physician's signature</div>
    ${line('Physician:', clinic.doctorName)}${line('PRC Lic. No.:', clinic.prcNumber)}${line('PTR No.:', clinic.ptrNumber)}${line('S2 No.:', clinic.s2Number)}</div>
</footer>
</body></html>`;
}
