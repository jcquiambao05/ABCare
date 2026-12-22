/**
 * Medicines that an allergy to one member may also affect.
 * DRAFT: the clinic doctor must review this list before it is used with patients.
 *
 * Medicine names: WHO ATC classification, groups J01C, J01E, D06BA, M01A and N02BA.
 * Brand names: Philippine product listings, December 2026. The list is not complete.
 *
 * Left out on purpose:
 * - Cephalosporins for a penicillin allergy. Reported cross-reactivity is about 2 to 5 percent.
 * - Celecoxib and furosemide for a sulfa allergy. Reviews found no cross-reaction with sulfa antibiotics.
 * - Paracetamol for an NSAID allergy.
 */
export interface AllergyFamily {
  name: string;
  /** How the family itself is written in allergy notes */
  words: string[];
  medicines: string[];
  brands: string[];
}

export const ALLERGY_FAMILIES: AllergyFamily[] = [
  {
    name: 'penicillin',
    words: ['penicillin', 'pcn'],
    medicines: [
      'amoxicillin', 'amoxiclav', 'coamoxiclav', 'ampicillin', 'bacampicillin', 'benzylpenicillin', 'cloxacillin', 'dicloxacillin',
      'flucloxacillin', 'nafcillin', 'oxacillin', 'phenoxymethylpenicillin', 'piperacillin', 'pivmecillinam', 'sultamicillin', 'ticarcillin',
    ],
    brands: ['amoxil', 'himox', 'augmentin', 'amoclav', 'natravox', 'piptaz', 'piptacare', 'pzbactam', 'tapipzo', 'tazobet', 'tazonix'],
  },
  {
    name: 'sulfa',
    words: ['sulfa', 'sulfonamide'],
    medicines: ['cotrimoxazole', 'trimoxazole', 'sulfamethoxazole', 'sulfadiazine', 'sulfasalazine', 'mafenide'],
    brands: [
      'bactrim', 'bactrizol', 'bacxal', 'baczine', 'bateral', 'borgal', 'globaxol', 'septrin',
      'flammacerium', 'flammazine', 'silvederma', 'zylfacare',
    ],
  },
  {
    name: 'NSAID',
    words: ['nsaid', 'inflammatory'],
    medicines: [
      'aspirin', 'acetylsalicylic', 'asa', 'aceclofenac', 'celecoxib', 'dexibuprofen', 'dexketoprofen', 'diclofenac', 'etodolac', 'etoricoxib',
      'flurbiprofen', 'ibuprofen', 'indometacin', 'indomethacin', 'ketoprofen', 'ketorolac', 'lornoxicam', 'loxoprofen', 'mefenamic', 'meloxicam',
      'nabumetone', 'naproxen', 'nimesulide', 'parecoxib', 'piroxicam', 'sulindac', 'tenoxicam', 'tolfenamic',
    ],
    brands: [
      'aspilets', 'besprin', 'cortal', 'advil', 'alaxan', 'medicol', 'dolfenal', 'ponstan', 'flanax', 'skelan',
      'cataflam', 'voltaren', 'celebrex', 'arcoxia', 'mobic', 'meloflam', 'neoxicam', 'ketomed', 'nidolid', 'feldene',
    ],
  },
];
