// Cross-month continuity: what the previous month's saved roster means for this month.
//
// A week (Monday to Sunday) can be split across two months, e.g. Mon 28 Dec to Sun 3 Jan.
// The weekly-off rule is per week, so both months must agree on who gives that week's off:
//
//   - If the previous month is saved, we look at what it ACTUALLY did:
//       it gave the person a weekly off in that week  -> this month gives none,
//       it did not                                     -> this month must give one,
//                                                         even if only 1-3 days of the week are ours.
//   - If the previous month is not saved, we fall back to the simple rule (assumption 1):
//       the month holding 4 or more of the week's days gives the off.
//
// Comp-offs: a public holiday worked last month earns a comp-off valid for 30 days. If it has not
// been taken yet, this month's validator reminds the manager (INFO).
import { addDays, formatDay, monthDates } from "./dates";
import type { Week } from "./calendar";
import type { EngineContext, Plan } from "./context";
import { planKey } from "./context";
import type { Conflict, DateStr, RosterEntry } from "./types";

/** How long a comp-off stays valid, in days (assumption 7). */
export const COMP_OFF_VALID_DAYS = 30;

/** What the previous month did in the first (split) week of this month, for one employee. */
export type PreviousWeekState = "GAVE_OFF" | "NO_OFF" | "UNKNOWN";

/** True when the week started in the previous month (it is the first, split week). */
export function startsLastMonth(week: Week): boolean {
  return week.days[0] !== week.monday;
}

/** The previous month's days of a split first week, e.g. ["2026-12-28", ..., "2026-12-31"]. */
function earlierDaysOf(week: Week): DateStr[] {
  const days: DateStr[] = [];
  let date = week.monday;
  while (date < week.days[0]) {
    days.push(date);
    date = addDays(date, 1);
  }
  return days;
}

/**
 * The previous month's saved entries for one employee in this week (empty if not saved).
 * `previousOfEmployee` is that person's list from ctx.previousByEmployee (or groupByEmployee).
 */
export function previousEntriesInWeek(previousOfEmployee: RosterEntry[], week: Week): RosterEntry[] {
  const found: RosterEntry[] = [];
  if (!startsLastMonth(week)) return found;
  const earlierDays = earlierDaysOf(week);
  for (const entry of previousOfEmployee) {
    if (earlierDays.includes(entry.date)) found.push(entry);
  }
  return found;
}

/** Did the previous month already give this employee the weekly off of this (split) week? */
export function previousWeekState(previousOfEmployee: RosterEntry[], week: Week): PreviousWeekState {
  const entries = previousEntriesInWeek(previousOfEmployee, week);
  if (entries.length === 0) return "UNKNOWN";
  for (const entry of entries) {
    if (entry.status === "WEEKLY_OFF") return "GAVE_OFF";
  }
  return "NO_OFF";
}

/** Must THIS month give the employee a weekly off in this week? */
export function weekNeedsOff(ctx: EngineContext, employeeId: string, week: Week): boolean {
  if (!startsLastMonth(week)) return week.getsWeeklyOff; // full week, or the split week at the month's end
  const state = previousWeekState(ctx.previousByEmployee[employeeId] ?? [], week);
  if (state === "GAVE_OFF") return false;
  if (state === "NO_OFF") return true;
  return week.getsWeeklyOff; // previous month not saved: the 4-day rule
}

/**
 * INFO reminders for comp-offs earned last month (public holiday worked) that are still valid
 * and not yet taken. Simple counting per employee:
 *   earned = holidays worked last month whose 30 days reach into this month
 *   taken  = comp-off days since the first of those holidays (last month and this month)
 * The newest unpaid holidays are reported.
 */
export function checkCarriedCompOffs(ctx: EngineContext, plan: Plan, out: Conflict[]): void {
  if (!ctx.input.previousEntries || ctx.input.previousEntries.length === 0) return;
  const monthStart = monthDates(ctx.input.month)[0];
  const thisMonthDates = monthDates(ctx.input.month);

  for (const employee of ctx.employees) {
    const previous = ctx.previousByEmployee[employee.id] ?? []; // this person's entries only
    // Holidays this person worked last month, still valid on the 1st of this month.
    const earned: DateStr[] = [];
    for (const entry of previous) {
      if (entry.status !== "WORK") continue;
      if (!ctx.holidayNameByDate[entry.date]) continue;
      if (addDays(entry.date, COMP_OFF_VALID_DAYS) < monthStart) continue;
      earned.push(entry.date);
    }
    if (earned.length === 0) continue;
    earned.sort();
    const firstEarned = earned[0];

    // Comp-off days taken since then, last month and this month.
    let taken = 0;
    for (const entry of previous) {
      if (entry.status === "COMP_OFF" && entry.date > firstEarned) taken++;
    }
    for (const date of thisMonthDates) {
      const entry = plan[planKey(employee.id, date)];
      if (entry && entry.status === "COMP_OFF") taken++;
    }

    const notTaken = earned.length - taken;
    for (let i = earned.length - notTaken; i < earned.length; i++) {
      const date = earned[i];
      const expires = addDays(date, COMP_OFF_VALID_DAYS);
      out.push({
        id: `COMP_OFF_CARRIED|${employee.id}|${date}`,
        severity: "INFO",
        type: "COMP_OFF_CARRIED",
        employeeIds: [employee.id],
        message:
          `${employee.name} worked ${ctx.holidayNameByDate[date]} (${formatDay(date)}) last month and has not taken ` +
          `that comp-off yet. It is valid until ${formatDay(expires)}.`,
        suggestions: [
          {
            kind: "MANAGER_DECISION",
            employeeId: employee.id,
            text: `Add a comp-off leave on or before ${formatDay(expires)} (Changes page).`,
          },
        ],
      });
    }
  }
}
