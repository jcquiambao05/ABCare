/**
 * Calendar days in the clinic's time zone, as "YYYY-MM-DD".
 * toISOString() gives the UTC day, which is yesterday in Manila before 8:00 AM.
 */
const CLINIC_TIME_ZONE = 'Asia/Manila';

export const clinicToday = (now: Date = new Date()): string =>
  now.toLocaleDateString('en-CA', { timeZone: CLINIC_TIME_ZONE });

/** "09:05", 24-hour clinic time */
export const clinicTime = (now: Date = new Date()): string =>
  now.toLocaleTimeString('en-GB', { timeZone: CLINIC_TIME_ZONE, hour: '2-digit', minute: '2-digit' });

export const addDays = (day: string, days: number): string =>
  new Date(Date.parse(day) + days * 86400000).toISOString().slice(0, 10);

/** January 31 plus one month is the last day of February */
export const addMonths = (day: string, months: number): string => {
  const [y, m, d] = day.split('-').map(Number);
  const lastOfMonth = new Date(Date.UTC(y, m + months, 0));
  return addDays(lastOfMonth.toISOString().slice(0, 10), Math.min(d, lastOfMonth.getUTCDate()) - lastOfMonth.getUTCDate());
};

/** 0 = Sunday, 6 = Saturday */
export const weekday = (day: string): number => new Date(day).getUTCDay();

/** "Friday, December 25, 2026" */
export const longDate = (day: string): string =>
  new Date(day).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
