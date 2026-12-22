/**
 * Calendar days in the clinic's time zone, as "YYYY-MM-DD".
 * toISOString() gives the UTC day, which is yesterday in Manila before 8:00 AM.
 */
const CLINIC_TIME_ZONE = 'Asia/Manila';

export const clinicToday = (now: Date = new Date()): string =>
  now.toLocaleDateString('en-CA', { timeZone: CLINIC_TIME_ZONE });

export const addDays = (day: string, days: number): string =>
  new Date(Date.parse(day) + days * 86400000).toISOString().slice(0, 10);

/** 0 = Sunday, 6 = Saturday */
export const weekday = (day: string): number => new Date(day).getUTCDay();

/** "Friday, December 25, 2026" */
export const longDate = (day: string): string =>
  new Date(day).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
