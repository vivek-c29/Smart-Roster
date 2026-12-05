// Which month a page shows when the URL has no ?month=.
// Nothing is hardcoded: the default comes from today's date and the rosters saved in the database.
import { prisma } from "./db";
import type { MonthStr } from "./engine";

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

/** "2026-12" -> "2027-01" */
export function nextMonthOf(month: MonthStr): MonthStr {
  let year = Number(month.slice(0, 4));
  let monthNumber = Number(month.slice(5, 7)) + 1;
  if (monthNumber === 13) {
    monthNumber = 1;
    year += 1;
  }
  return `${year}-${String(monthNumber).padStart(2, "0")}`;
}

/** "2027-01" -> "2026-12" */
export function previousMonthOf(month: MonthStr): MonthStr {
  let year = Number(month.slice(0, 4));
  let monthNumber = Number(month.slice(5, 7)) - 1;
  if (monthNumber === 0) {
    monthNumber = 12;
    year -= 1;
  }
  return `${year}-${String(monthNumber).padStart(2, "0")}`;
}

/** Today's month in UTC, e.g. "2026-12". */
export function currentMonth(): MonthStr {
  return new Date().toISOString().slice(0, 7);
}

/**
 * The month a page should show.
 *   1. A valid ?month= in the URL always wins.
 *   2. Otherwise next month (managers plan ahead), if its roster is already saved.
 *   3. Otherwise this month, if its roster is saved.
 *   4. Otherwise the latest saved roster.
 *   5. Nothing saved yet: next month, ready to generate.
 */
export async function pickMonth(value: string | string[] | undefined): Promise<MonthStr> {
  if (typeof value === "string" && MONTH_PATTERN.test(value)) return value;

  const next = nextMonthOf(currentMonth());
  const saved = await prisma.roster.findMany({ select: { month: true }, orderBy: { month: "asc" } });
  const savedMonths: MonthStr[] = [];
  for (const roster of saved) savedMonths.push(roster.month);

  if (savedMonths.includes(next)) return next;
  if (savedMonths.includes(currentMonth())) return currentMonth();
  if (savedMonths.length > 0) return savedMonths[savedMonths.length - 1];
  return next;
}

/**
 * The saved-roster months a dated change (a leave, a holiday) can affect: every month from
 * startDate to endDate, plus the month after, because each month looks back at the previous one
 * (split week, comp-offs). "2027-01-30".."2027-02-02" -> ["2027-01", "2027-02", "2027-03"].
 */
export function monthsAround(startDate: string, endDate: string): MonthStr[] {
  const months: MonthStr[] = [];
  let month = startDate.slice(0, 7);
  const last = nextMonthOf(endDate.slice(0, 7));
  while (month <= last) {
    months.push(month);
    month = nextMonthOf(month);
  }
  return months;
}
