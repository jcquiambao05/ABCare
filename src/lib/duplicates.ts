import type { Patient } from '../types/index';
import { api } from './api';
import { phoneDigits } from './inputRules';

/** Another patient with the same full name or the same contact number */
export async function findDuplicate(typed: { full_name: string; contact_number: string }, ownId?: string): Promise<Patient | null> {
  const name = typed.full_name.trim().toLowerCase();
  if (name.length < 3) return null;
  const phone = phoneDigits(typed.contact_number);
  try {
    const patients: Patient[] = await api('/api/patients');
    return patients.find(p => p.id !== ownId
      && (p.full_name.toLowerCase() === name || (phone !== '' && phoneDigits(p.contact_number) === phone))) ?? null;
  } catch { return null; } // the check is a help, it must not block saving
}
