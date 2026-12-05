// Maximum working days in a row (HARD rule, Phase 4b H2).
//
// One weekly off per Monday-Sunday week is not enough on its own: an off on Monday one week and
// on Sunday the next week means 12 working days in a row. So the rules also set a limit
// (rules.maxConsecutiveWorkDays, default 10, editable on the Setup page).
//
// Why 10 and not 6: with exactly one weekly off per week, a limit of 6 means a day off can only ever
// move EARLIER in the week, never later, so Sunday rotation stops and the plan gets boxed in
// (tested on January 2027: 2 -> 17 HARD conflicts). 10 still blocks the worst case of 12 days.
//
// A "rest day" is any day that is not WORK: weekly off, leave, comp-off or holiday.
// Streaks are counted across the month boundary using last month's saved roster.
import { addDays, formatDay, monthDates } from "./dates";
import { planKey, type EngineContext, type Plan } from "./context";
import type { Conflict, DateStr, RosterEntry } from "./types";

/** Used when the database has no rules row yet. */
export const DEFAULT_MAX_CONSECUTIVE_WORK_DAYS = 10;

/** This month's entry for the day, else last month's saved entry, else undefined (not known). */
function entryOn(ctx: EngineContext, plan: Plan, employeeId: string, date: DateStr): RosterEntry | undefined {
  const key = planKey(employeeId, date);
  return plan[key] ?? ctx.previousPlan[key];
}

/**
 * How many days in a row the employee works right BEFORE this date.
 * Example: off on Sunday, works Mon-Sat -> workStreakBefore(next Sunday) = 6.
 */
export function workStreakBefore(ctx: EngineContext, plan: Plan, employeeId: string, date: DateStr): number {
  let count = 0;
  let day = addDays(date, -1);
  // Stop at the first rest day, or where we have no data (before last month's saved roster).
  for (let i = 0; i < 62; i++) {
    const entry = entryOn(ctx, plan, employeeId, day);
    if (!entry || entry.status !== "WORK") break;
    count++;
    day = addDays(day, -1);
  }
  return count;
}

/**
 * HARD check: every run of working days longer than the limit becomes one conflict.
 * A run is reported by the month it ends in, so a run that starts last month and continues
 * into this month is reported here.
 */
export function checkWorkStreaks(ctx: EngineContext, plan: Plan, out: Conflict[]): void {
  const limit = ctx.input.rules.maxConsecutiveWorkDays;
  const thisMonth = monthDates(ctx.input.month);
  const monthStart = thisMonth[0];

  // Days to walk: last month's saved days (if any), then this month.
  const days: DateStr[] = [];
  for (let day = addDays(monthStart, -31); day < monthStart; day = addDays(day, 1)) days.push(day);
  for (const day of thisMonth) days.push(day);

  for (const employee of ctx.employees) {
    let streakStart: DateStr | null = null;
    let streakLength = 0;
    let lastWorkDay: DateStr | null = null;

    // Called when a run of working days ends (at a rest day or at the end of the month).
    const finishRun = () => {
      if (streakStart && lastWorkDay && streakLength > limit && lastWorkDay >= monthStart) {
        // Point at the first day over the limit (inside this month, so the grid can show it).
        let firstOver = addDays(streakStart, limit);
        if (firstOver < monthStart) firstOver = monthStart;
        out.push({
          id: `TOO_MANY_DAYS_IN_A_ROW|${employee.id}|${streakStart}`,
          severity: "HARD",
          type: "TOO_MANY_DAYS_IN_A_ROW",
          date: firstOver,
          employeeIds: [employee.id],
          message:
            `${employee.name} works ${streakLength} days in a row (${formatDay(streakStart)} to ${formatDay(lastWorkDay)}); ` +
            `the limit is ${limit}.`,
          suggestions: [
            {
              kind: "MANAGER_DECISION",
              employeeId: employee.id,
              date: firstOver,
              text: `Give a rest day by ${formatDay(addDays(streakStart, limit))}: move a weekly off earlier, or approve the extra days as overtime.`,
            },
          ],
        });
      }
      streakStart = null;
      streakLength = 0;
    };

    for (const day of days) {
      const entry = entryOn(ctx, plan, employee.id, day);
      if (entry && entry.status === "WORK") {
        if (streakStart === null) streakStart = day;
        streakLength++;
        lastWorkDay = day;
      } else {
        finishRun(); // a rest day, or a day we know nothing about
      }
    }
    finishRun();
  }
}
