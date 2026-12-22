import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allergyMatch } from '../src/clinic/allergies.js';
import { ALLERGY_FAMILIES } from '../src/clinic/allergyFamilies.js';

const family = (medicine: string, notes: string) => allergyMatch(medicine, notes)?.family;

test('a medicine named in the allergy notes matches', () => {
  assert.deepEqual(allergyMatch('Cetirizine 10mg', 'Cetirizine (rash)'), { family: null });
  assert.equal(family('Penicillin V', 'Allergic to penicillins'), 'penicillin');
});

test('medicines and brands of the same family match', () => {
  assert.equal(family('Amoxicillin 500mg', 'Penicillin allergy'), 'penicillin');
  assert.equal(family('Augmentin 625mg', 'PCN'), 'penicillin');
  assert.equal(family('Co-amoxiclav', 'amoxicillin'), 'penicillin');
  assert.equal(family('Mefenamic acid 500mg', 'NSAID allergy — causes urticaria'), 'NSAID');
  assert.equal(family('Alaxan FR', 'Aspirin'), 'NSAID');
  assert.equal(family('Cotrimoxazole 800/160', 'Sulfa drug allergy'), 'sulfa');
  assert.equal(family('Flammazine cream', 'Bactrim'), 'sulfa');
});

test('common spellings of the same name match', () => {
  assert.equal(family('Amoxicilin', 'Penicilin'), 'penicillin');
  assert.equal(family('Sulphadiazine', 'Sulpha'), 'sulfa');
});

test('every name in the list is found from its family name', () => {
  for (const f of ALLERGY_FAMILIES) for (const name of [...f.medicines, ...f.brands]) assert.equal(family(name, f.words[0]), f.name, name);
});

test('medicines outside the family do not match', () => {
  for (const [medicine, notes] of [
    ['Ferrous sulfate', 'Sulfa'], ['Salbutamol sulphate', 'Sulfa drug allergy'], ['Furosemide', 'Sulfa'], ['Celecoxib', 'Sulfa'],
    ['Paracetamol 500mg', 'NSAID allergy'], ['Tranexamic acid', 'Mefenamic acid'], ['Folic acid tablet', 'Mefenamic acid tablet'],
    ['Cefalexin', 'Penicillin'], ['Penicillamine', 'Penicillin'], ['Amoxicillin', 'Dust mite allergy'], ['Amoxicillin', 'NSAID allergy'],
    ['Cetirizine 10mg', 'Shellfish'], ['Ibuprofen', 'No known drug allergies'], ['Ibuprofen', ''],
  ]) assert.equal(allergyMatch(medicine, notes), null, `${medicine} with ${notes}`);
});
