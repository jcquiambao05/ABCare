// Display formatting shared by every screen. Missing or unreadable values show as a dash.

export const EMPTY = '—';

type DateInput = string | number | Date | null | undefined;

function toDate(value: DateInput): Date | null {
  if (value === null || value === undefined || value === '') return null;
  // A plain YYYY-MM-DD is a calendar day, so it must not shift with the time zone
  const day = typeof value === 'string' && /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (day) {
    const [y, m, d] = [Number(day[1]), Number(day[2]), Number(day[3])];
    const date = new Date(y, m - 1, d);
    return date.getMonth() === m - 1 && date.getDate() === d ? date : null;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** "Mar 20, 2026" */
export function formatDate(value: DateInput): string {
  const date = toDate(value);
  return date ? date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : EMPTY;
}

/** Full years since the date of birth, or null when it is missing, unreadable or in the future */
export function calcAge(dob: DateInput, now: Date = new Date()): number | null {
  const born = toDate(dob);
  if (!born || born > now) return null;
  const hadBirthday = now.getMonth() > born.getMonth()
    || (now.getMonth() === born.getMonth() && now.getDate() >= born.getDate());
  return now.getFullYear() - born.getFullYear() - (hadBirthday ? 0 : 1);
}

/** "0915 123 4509". Numbers that are not Philippine mobile numbers are shown as entered. */
export function formatPhone(value: string | null | undefined): string {
  const raw = value?.trim();
  if (!raw) return EMPTY;
  if (!/^\+?[\d\s().-]+$/.test(raw)) return raw;
  const digits = raw.replace(/\D/g, '').replace(/^63(?=9\d{9}$)/, '0');
  return /^09\d{9}$/.test(digits) ? `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}` : raw;
}

// Words that belong to the surname that follows them, as in "Juan Dela Cruz"
const SURNAME_PREFIXES = new Set(['de', 'del', 'dela', 'delas', 'delos', 'la', 'las', 'los', 'san', 'santa', 'santo', 'sta', 'sto']);
const SUFFIX = /^(jr|sr|ii|iii|iv)\.?$/i;
const TITLE = /^(dr|dra|mr|mrs|ms|engr|atty)\.?$/i;

/** Splits "Last, First Middle" or "First Middle Last" */
function splitName(fullName: string | null | undefined): { last: string; given: string[]; suffix: string } {
  const name = (fullName ?? '').trim().replace(/\s+/g, ' ');
  let last = '';
  let given: string[];
  let suffix = '';

  const comma = name.indexOf(',');
  if (comma > 0) {
    last = name.slice(0, comma).trim();
    given = name.slice(comma + 1).split(/[\s,]+/).filter(Boolean);
  } else {
    given = name.split(/[\s,]+/).filter(Boolean);
  }
  while (given.length > 1 && TITLE.test(given[0])) given.shift();
  if (given.length > 1 && SUFFIX.test(given[given.length - 1])) suffix = given.pop()!;

  if (!last && given.length) {
    let start = given.length - 1;
    while (start > 1 && SURNAME_PREFIXES.has(given[start - 1].toLowerCase().replace('.', ''))) start--;
    last = given.splice(start).join(' ');
  }
  return { last, given, suffix };
}

/** "Last, First M." The last given name becomes the initial, so show full_name on the record itself. */
export function formatName(fullName: string | null | undefined): string {
  const { last, given, suffix } = splitName(fullName);
  if (!last) return EMPTY;
  if (!given.length) return [last, suffix].filter(Boolean).join(' ');
  const middle = given.length > 1 ? `${given[given.length - 1][0].toUpperCase()}.` : '';
  const first = middle ? given.slice(0, -1) : given;
  return `${last}, ${[...first, middle, suffix].filter(Boolean).join(' ')}`;
}

/** First name then surname, "JT" for "Torres, Josephine A." */
export function initialsOf(fullName: string | null | undefined): string {
  const { last, given } = splitName(fullName);
  return `${given[0]?.[0] ?? ''}${last[0] ?? ''}`.toUpperCase() || '?';
}

/** First letter of the surname; Ñ files under N, and names without a letter under # */
export function cabinetOf(fullName: string | null | undefined): string {
  const letter = splitName(fullName).last.normalize('NFD')[0]?.toUpperCase() ?? '';
  return /[A-Z]/.test(letter) ? letter : '#';
}

/** Sort order by surname, then by the rest of the name */
export function compareNames(a: string | null | undefined, b: string | null | undefined): number {
  const [x, y] = [splitName(a), splitName(b)];
  return x.last.localeCompare(y.last, undefined, { sensitivity: 'base' })
    || x.given.join(' ').localeCompare(y.given.join(' '), undefined, { sensitivity: 'base' });
}
