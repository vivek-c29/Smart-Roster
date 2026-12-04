// Coverage summary for the UI: for every brand-process and every day of the month,
// how many people are needed and how many are actually rostered on it.
// Pure function (no database), so the dashboard and the grid show the same numbers as the validator.
import { monthDates } from "./dates";
import { requiredStaff } from "./calendar";
import { buildContext } from "./context";
import type { DateStr, EngineInput, RosterEntry } from "./types";

export type CoverageCell = {
  needed: number; // 0 = closed that day
  covered: number; // people rostered WORK with this brand-process as a task
  employeeIds: string[]; // who covers it
};

/** One brand-process's month: date -> cell. */
export type CoverageRow = {
  brandProcessId: string;
  days: Record<DateStr, CoverageCell>;
};

export type CoverageSummary = {
  rows: CoverageRow[];
  requiredSlots: number; // sum of "needed" over all required days
  filledSlots: number; // sum of min(covered, needed)
  shortDays: number; // brand-process days where covered < needed
};

export function coverageSummary(input: EngineInput, entries: RosterEntry[]): CoverageSummary {
  const ctx = buildContext(input);
  const dates = monthDates(input.month);

  // Index who covers what: "bpId|date" -> employee ids.
  const coverers: Record<string, string[]> = {};
  for (const entry of entries) {
    if (entry.status !== "WORK") continue;
    for (const task of entry.tasks) {
      const key = `${task.brandProcessId}|${entry.date}`;
      if (!coverers[key]) coverers[key] = [];
      coverers[key].push(entry.employeeId);
    }
  }

  const rows: CoverageRow[] = [];
  let requiredSlots = 0;
  let filledSlots = 0;
  let shortDays = 0;

  for (const bp of input.brandProcesses) {
    const brand = ctx.brandById[bp.brandId];
    if (!brand || !brand.active) continue; // inactive brands need no cover

    const days: Record<DateStr, CoverageCell> = {};
    for (const date of dates) {
      const needed = requiredStaff(ctx, bp.id, date);
      const employeeIds = coverers[`${bp.id}|${date}`] ?? [];
      days[date] = { needed, covered: employeeIds.length, employeeIds };

      if (needed > 0) {
        requiredSlots += needed;
        filledSlots += Math.min(employeeIds.length, needed);
        if (employeeIds.length < needed) shortDays += 1;
      }
    }
    rows.push({ brandProcessId: bp.id, days });
  }

  return { rows, requiredSlots, filledSlots, shortDays };
}
