/**
 * Compares a medicine name with the allergies written in the patient record:
 * the same word, or two medicines of one family in allergyFamilies.ts.
 * A medicine or brand that is not in that list is only found by the same word.
 */
import { ALLERGY_FAMILIES } from './allergyFamilies.js';

// Words that say nothing about which medicine it is
const COMMON_WORDS = new Set([
  'allergy', 'allergies', 'allergic', 'known', 'none', 'rash', 'severe', 'mild', 'reaction', 'reactions', 'hives', 'swelling', 'causes',
  'drug', 'drugs', 'medicine', 'medicines', 'medication', 'medications', 'food', 'with', 'from', 'after', 'when', 'taking', 'and', 'the', 'for',
  'tablet', 'tablets', 'capsule', 'capsules', 'syrup', 'suspension', 'drops', 'cream', 'ointment', 'injection', 'oral', 'forte',
  'acid', 'sodium', 'potassium', 'calcium', 'hydrochloride', 'sulfate', 'daily', 'once', 'twice',
]);

/** One spelling for "sulpha" and "sulfa", and for "amoxicilin" and "amoxicillin" */
const simplify = (word: string) => word.replace(/sulph/g, 'sulf').replace(/(.)\1+/g, '$1');

const wordsOf = (text: string): string[] =>
  (text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/sulph/g, 'sulf').match(/[a-z]+/g) ?? [])
    .filter(word => word.length >= 3 && !COMMON_WORDS.has(word))
    .map(simplify);

/** "sulfa" matches "sulfamethoxazole", and "penicillins" matches "penicillin" */
const sameMedicine = (a: string, b: string): boolean => {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short === long || (short.length >= 5 && long.startsWith(short));
};

const FAMILIES = ALLERGY_FAMILIES.map(f => ({ name: f.name, members: [...f.words, ...f.medicines, ...f.brands].map(simplify) }));

/** Null when nothing matches. `family` is set when both belong to one family. */
export function allergyMatch(medicine: string, allergyNotes: string): { family: string | null } | null {
  const names = wordsOf(medicine);
  const allergies = wordsOf(allergyNotes);
  const inFamily = (words: string[], members: string[]) => words.some(word => members.some(member => sameMedicine(word, member)));

  const family = FAMILIES.find(f => inFamily(names, f.members) && inFamily(allergies, f.members));
  if (family) return { family: family.name };
  return allergies.some(word => names.some(name => sameMedicine(word, name))) ? { family: null } : null;
}
