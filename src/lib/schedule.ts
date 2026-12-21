import { localDay } from './format';

export interface ScheduleBlock { id: string; block_date: string; reason: string | null; }

/** The clinic is closed on Sundays */
export const isSunday = (day: string): boolean => new Date(`${day}T12:00:00`).getDay() === 0;

/** "2026-12" for the month the date is in */
export const monthKey = (date: Date): string => localDay(date).slice(0, 7);
