// Date helpers. Dates are "YYYY-MM-DD" strings and all maths uses UTC, so the server's
// timezone can never shift a day.
import type { DateStr, MonthStr } from "./types";

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function toUtc(date: DateStr): Date {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function fromUtc(value: Date): DateStr {
  return value.toISOString().slice(0, 10);
}

/** 0 = Sunday ... 6 = Saturday */
export function weekdayOf(date: DateStr): number {
  return toUtc(date).getUTCDay();
}

export function addDays(date: DateStr, days: number): DateStr {
  const value = toUtc(date);
  value.setUTCDate(value.getUTCDate() + days);
  return fromUtc(value);
}

/** Every date in the month, in order. */
export function monthDates(month: MonthStr): DateStr[] {
  const dates: DateStr[] = [];
  let current = `${month}-01`;
  while (current.startsWith(month)) {
    dates.push(current);
    current = addDays(current, 1);
  }
  return dates;
}

/** The Monday on or before the date (weeks run Monday to Sunday). */
export function mondayOf(date: DateStr): DateStr {
  const weekday = weekdayOf(date);
  const daysSinceMonday = (weekday + 6) % 7;
  return addDays(date, -daysSinceMonday);
}

export function isBetween(date: DateStr, start: DateStr, end: DateStr): boolean {
  // "YYYY-MM-DD" strings sort the same way as the dates they represent.
  return date >= start && date <= end;
}

/** "Sun 3 Jan" */
export function formatDay(date: DateStr): string {
  const value = toUtc(date);
  return `${DAY_NAMES[value.getUTCDay()]} ${value.getUTCDate()} ${MONTH_NAMES[value.getUTCMonth()]}`;
}

export function dayName(weekday: number): string {
  return DAY_NAMES[weekday];
}
