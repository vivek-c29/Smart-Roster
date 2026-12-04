// USP 5 - Fairness report.
// The weekly-off picker already shares Sunday offs around (a cost of +3 per Sunday off already
// given). This report makes the result visible: per employee, how many Sundays and weekends off,
// how often their preferred day was honoured, and how much backup work they did.
import { buildContext } from "./context";
import { weekdayOf } from "./dates";
import type { EngineInput, RosterEntry } from "./types";

export type FairnessRow = {
  employeeId: string;
  workingDays: number;
  weeklyOffs: number;
  sundayOffs: number; // weekly offs that fell on a Sunday
  weekendOffs: number; // weekly offs on Saturday or Sunday
  preferredHonoured: number; // weekly offs on one of their preferred days
  hasPreference: boolean;
  wantsSundays: boolean; // prefers Sunday, or has no preference: Sunday fairness applies to them
  backupCovers: number; // days they covered someone else's process
  holidaysWorked: number; // public holidays worked (each earns a comp-off)
  leaveDays: number; // leave + comp-off days
  sundayDiff: number | null; // sundayOffs minus the Sunday-seekers' average; null if they prefer another day
};

export type FairnessReport = {
  rows: FairnessRow[];
  // The Sunday numbers below only include people who want Sundays off (prefer Sunday or no
  // preference). Someone who asked for Wednesdays is not "unfairly" short of Sundays.
  averageSundayOffs: number;
  minSundayOffs: number;
  maxSundayOffs: number;
};

export function fairnessReport(input: EngineInput, entries: RosterEntry[]): FairnessReport {
  const ctx = buildContext(input);

  // Start every active employee at zero.
  const rowById: Record<string, FairnessRow> = {};
  for (const e of ctx.employees) {
    rowById[e.id] = {
      employeeId: e.id,
      workingDays: 0,
      weeklyOffs: 0,
      sundayOffs: 0,
      weekendOffs: 0,
      preferredHonoured: 0,
      hasPreference: e.preferredOffDays.length > 0,
      wantsSundays: e.preferredOffDays.length === 0 || e.preferredOffDays.includes(0),
      backupCovers: 0,
      holidaysWorked: 0,
      leaveDays: 0,
      sundayDiff: null,
    };
  }

  // Count each employee-day.
  for (const entry of entries) {
    const row = rowById[entry.employeeId];
    if (!row) continue; // inactive or removed employee
    const weekday = weekdayOf(entry.date);

    if (entry.status === "WORK") {
      row.workingDays += 1;
      if (entry.tasks.some((t) => t.isBackupCover)) row.backupCovers += 1;
      if (ctx.holidayNameByDate[entry.date] !== undefined) row.holidaysWorked += 1;
    } else if (entry.status === "WEEKLY_OFF") {
      row.weeklyOffs += 1;
      if (weekday === 0) row.sundayOffs += 1;
      if (weekday === 0 || weekday === 6) row.weekendOffs += 1;
      if (ctx.employeeById[entry.employeeId].preferredOffDays.includes(weekday)) row.preferredHonoured += 1;
    } else if (entry.status === "LEAVE" || entry.status === "COMP_OFF") {
      row.leaveDays += 1;
    }
  }

  const rows: FairnessRow[] = Object.values(rowById);
  let total = 0;
  let seekers = 0;
  let min = Infinity;
  let max = 0;
  for (const row of rows) {
    if (!row.wantsSundays) continue;
    seekers += 1;
    total += row.sundayOffs;
    if (row.sundayOffs < min) min = row.sundayOffs;
    if (row.sundayOffs > max) max = row.sundayOffs;
  }
  const average = seekers > 0 ? total / seekers : 0;
  for (const row of rows) {
    if (row.wantsSundays) row.sundayDiff = Math.round((row.sundayOffs - average) * 10) / 10;
  }

  // Same order as the roster: by employee code.
  rows.sort((a, b) => ctx.employeeById[a.employeeId].code.localeCompare(ctx.employeeById[b.employeeId].code));

  return {
    rows,
    averageSundayOffs: Math.round(average * 10) / 10,
    minSundayOffs: seekers > 0 ? min : 0,
    maxSundayOffs: max,
  };
}
