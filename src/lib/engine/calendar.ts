// STEP 1 - Calendar.
// Answers: "On this date, does this brand-process need cover, and how many people?"
// This is the BRAND's operating calendar. It is separate from any employee's schedule.
import { monthDates, mondayOf, weekdayOf } from "./dates";
import type { EngineContext } from "./context";
import type { DateStr, MonthStr } from "./types";

/**
 * How many people a brand-process needs on a date. 0 means it is closed that day.
 *
 * Rules:
 * 1. Closed if the weekday is not one of its operating weekdays.
 * 2. Closed on a public holiday unless it is "open on holidays".
 * 3. Otherwise: a date override wins, then a weekday override, then the normal minimum.
 */
export function requiredStaff(ctx: EngineContext, brandProcessId: string, date: DateStr): number {
  // The answer never changes during one run, and this is asked thousands of times, so it is
  // worked out once per brand-process and date and then remembered.
  const cacheKey = `${brandProcessId}|${date}`;
  const cached = ctx.requiredCache[cacheKey];
  if (cached !== undefined) return cached;
  const needed = workOutRequiredStaff(ctx, brandProcessId, date);
  ctx.requiredCache[cacheKey] = needed;
  return needed;
}

function workOutRequiredStaff(ctx: EngineContext, brandProcessId: string, date: DateStr): number {
  const bp = ctx.brandProcessById[brandProcessId];
  if (!bp) return 0;

  const weekday = weekdayOf(date);
  if (!bp.operatingWeekdays.includes(weekday)) return 0;

  const isHoliday = ctx.holidayNameByDate[date] !== undefined;
  if (isHoliday && !bp.openOnHolidays) return 0;

  let dateOverride: number | null = null;
  let weekdayOverride: number | null = null;
  for (const o of ctx.overridesByBp[brandProcessId] ?? []) {
    if (o.date === date) dateOverride = o.minStaff;
    else if (o.date === null && o.weekday === weekday) weekdayOverride = o.minStaff;
  }
  if (dateOverride !== null) return dateOverride;
  if (weekdayOverride !== null) return weekdayOverride;
  return bp.minStaff;
}

/** Does this employee have any PRIMARY duty that needs cover on this date? */
export function primaryDutiesOn(ctx: EngineContext, employeeId: string, date: DateStr): string[] {
  const duties: string[] = [];
  for (const bpId of ctx.primaryBpIdsByEmployee[employeeId] ?? []) {
    if (requiredStaff(ctx, bpId, date) > 0) duties.push(bpId);
  }
  return duties;
}

/** A Monday-to-Sunday week, clipped to the month. */
export type Week = {
  monday: DateStr;
  days: DateStr[]; // only the days that fall inside the month
  getsWeeklyOff: boolean; // assumption 1: only if 4 or more days fall inside the month
};

export function monthWeeks(month: MonthStr): Week[] {
  const weeks: Week[] = [];
  for (const date of monthDates(month)) {
    const monday = mondayOf(date);
    let week = weeks.find((w) => w.monday === monday);
    if (!week) {
      week = { monday, days: [], getsWeeklyOff: false };
      weeks.push(week);
    }
    week.days.push(date);
  }
  for (const week of weeks) {
    week.getsWeeklyOff = week.days.length >= 4;
  }
  return weeks;
}
