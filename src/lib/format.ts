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

/** Surname alone, for small calendar labels */
export function surnameOf(fullName: string | null | undefined): string {
  return splitName(fullName).last || EMPTY;
}

/** "2026-12-21" in the clinic computer's time zone. toISOString would give yesterday before 8 AM in Manila. */
export function localDay(value: DateInput = new Date()): string {
  const date = toDate(value);
  if (!date) return '';
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** "40 yrs" or a dash; the date of birth wins over the typed age */
export function ageOf(patient: { date_of_birth?: string | null; age?: number | null }): number | null {
  return calcAge(patient.date_of_birth) ?? patient.age ?? null;
}

export function photoUrl(path: string | null | undefined): string | null {
  return path ? `/${path}` : null;
}

export function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

/** For text placed in the printed HTML pages */
export function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
}

/** "9:30 AM" from "09:30" or "09:30:00" */
export function formatTime(value: string | null | undefined): string {
  const match = /^(\d{1,2}):(\d{2})/.exec(value ?? '');
  if (!match) return EMPTY;
  const hour = Number(match[1]);
  return `${hour % 12 || 12}:${match[2]} ${hour < 12 ? 'AM' : 'PM'}`;
}

/** "Mar 20, 2026, 9:30 AM" */
export function formatDateTime(value: DateInput): string {
  const date = toDate(value);
  return date ? `${formatDate(date)}, ${date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}` : EMPTY;
}

/** Address for a phone link, or null when there is no usable number */
export function telLink(value: string | null | undefined): string | null {
  const digits = (value ?? '').replace(/[^\d+]/g, '');
  return digits.length >= 7 ? `tel:${digits}` : null;
}
