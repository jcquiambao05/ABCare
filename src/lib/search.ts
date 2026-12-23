import { compareNames } from './format';

const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Finds patients by name in any word order, or by phone number. Empty text finds all. Sorted by surname. */
export function searchPatients<T extends { full_name: string; contact_number?: string | null }>(patients: T[], query: string): T[] {
  const words = plain(query).split(/[\s,]+/).filter(Boolean);
  const digits = /^[\d\s()+-]+$/.test(query) ? query.replace(/\D/g, '') : '';
  return patients
    .filter(p => {
      const name = plain(p.full_name);
      return words.every(w => name.includes(w))
        || (digits.length >= 3 && (p.contact_number ?? '').replace(/\D/g, '').includes(digits));
    })
    .sort((a, b) => compareNames(a.full_name, b.full_name));
}
