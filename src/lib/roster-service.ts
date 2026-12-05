// Server-side glue between the database (load.ts) and the pure engine.
// Pages and API routes call these instead of repeating the same load -> engine -> save steps.
import { prisma } from "./db";
import { loadEngineInput, loadRosterEntries, saveRoster } from "./load";
import { nextMonthOf } from "./month";
import {
  coverageSummary,
  repairRoster,
  scopeOfChange,
  validateRoster,
  type Conflict,
  type CoverageSummary,
  type EngineInput,
  type MonthStr,
  type RosterEntry,
} from "./engine";

/** Everything a page needs to show one month. */
export type RosterState = {
  month: MonthStr;
  input: EngineInput;
  entries: RosterEntry[] | null; // null = not generated yet
  conflicts: Conflict[];
  coverage: CoverageSummary | null;
  version: number | null;
};

/** Load a month and re-check it. Conflicts are always computed fresh, never stored. */
export async function getRosterState(month: MonthStr): Promise<RosterState> {
  const [input, entries, roster] = await Promise.all([
    loadEngineInput(month),
    loadRosterEntries(month),
    prisma.roster.findUnique({ where: { month }, select: { version: true } }),
  ]);
  if (!entries) {
    return { month, input, entries: null, conflicts: [], coverage: null, version: null };
  }
  return {
    month,
    input,
    entries,
    conflicts: validateRoster(input, entries),
    coverage: coverageSummary(input, entries),
    version: roster ? roster.version : null,
  };
}

/** What auto-repair did to one saved month after a data change. */
export type RepairReport = {
  month: MonthStr;
  changedDays: number;
  hardConflicts: number;
};

/**
 * Run a data change (e.g. "add a leave", "edit a rule") and then repair every saved roster
 * so it stays valid (requirement F4: no full manual rebuild).
 *
 * Steps:
 *   1. Load the engine input and roster of every saved month BEFORE the change.
 *   2. Run the change (the database write).
 *   3. Load the input AFTER the change, ask the engine which people/days are affected,
 *      re-plan only those, and save the month if anything moved.
 * Months go in date order, so a repaired month is saved before the next month looks back at it
 * (cross-month continuity).
 */
export async function applyWithRepair(
  change: () => Promise<void>,
  onlyMonths?: MonthStr[], // limit the repair to these months (default: every saved month)
): Promise<RepairReport[]> {
  let rosters = await prisma.roster.findMany({ select: { month: true }, orderBy: { month: "asc" } });
  if (onlyMonths) rosters = rosters.filter((r) => onlyMonths.includes(r.month));

  const before: { month: MonthStr; input: EngineInput; entries: RosterEntry[] }[] = [];
  for (const roster of rosters) {
    const [input, entries] = await Promise.all([loadEngineInput(roster.month), loadRosterEntries(roster.month)]);
    if (entries) before.push({ month: roster.month, input, entries });
  }

  await change();

  const reports: RepairReport[] = [];
  for (const old of before) {
    const newInput = await loadEngineInput(old.month);
    const scope = scopeOfChange(old.input, newInput);
    const repaired = repairRoster(newInput, old.entries, scope);
    const changedDays = countChangedDays(old.entries, repaired);

    // Save when days moved, or when the employee list changed (an entry was removed or added).
    if (changedDays > 0 || repaired.length !== old.entries.length) {
      await saveRoster(old.month, repaired);
    }
    const hardConflicts = validateRoster(newInput, repaired).filter((c) => c.severity === "HARD").length;
    reports.push({ month: old.month, changedDays, hardConflicts });
  }
  return reports;
}

/**
 * Save one month's roster, then repair the NEXT month if it is already saved, because the next
 * month looks back at how this one ends (split week weekly off, comp-offs).
 */
export async function saveAndRepairNextMonth(month: MonthStr, entries: RosterEntry[]): Promise<RepairReport[]> {
  return applyWithRepair(async () => {
    await saveRoster(month, entries);
  }, [nextMonthOf(month)]);
}

/** How many employee-days differ between two rosters (status or tasks). */
export function countChangedDays(before: RosterEntry[], after: RosterEntry[]): number {
  const oldByKey: Record<string, string> = {};
  for (const e of before) oldByKey[`${e.employeeId}|${e.date}`] = dayFingerprint(e);
  let changed = 0;
  for (const e of after) {
    const old = oldByKey[`${e.employeeId}|${e.date}`];
    if (old !== undefined && old !== dayFingerprint(e)) changed += 1;
  }
  return changed;
}

function dayFingerprint(e: RosterEntry): string {
  const tasks = e.tasks.map((t) => `${t.brandProcessId}:${t.isBackupCover}`).sort().join(",");
  return `${e.status}|${tasks}`;
}

/** Counts by severity, returned after every roster change so the UI can show a quick summary. */
export function summarizeConflicts(conflicts: Conflict[]): { hard: number; soft: number; info: number } {
  let hard = 0;
  let soft = 0;
  let info = 0;
  for (const c of conflicts) {
    if (c.severity === "HARD") hard += 1;
    else if (c.severity === "SOFT") soft += 1;
    else info += 1;
  }
  return { hard, soft, info };
}
