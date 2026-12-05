// Handling changes (requirement F) without rebuilding the whole roster.
//
// When something changes (a new leave, a rule edit...), we:
//   1. work out WHO and WHICH DAYS the change can affect (the "scope"),
//   2. re-plan only those people in only those weeks, keeping manual (locked) entries,
//      and preferring to keep each person's existing weekly off where it still works,
//   3. re-assign tasks for the affected days and re-validate everything.
// The what-if preview runs the same repair on a copy and reports what would change.
import { monthDates } from "./dates";
import { monthWeeks } from "./calendar";
import { initialEntry } from "./availability";
import { assignTasks } from "./assign";
import { assignWeeklyOffs } from "./weeklyOff";
import { validateRoster } from "./validate";
import { previousWeekState, startsLastMonth } from "./continuity";
import { buildContext, entriesFromPlan, groupByEmployee, planFromEntries, planKey, trainedIds } from "./context";
import type { ChangePreview, Conflict, DateStr, EngineInput, RosterEntry } from "./types";

export type ChangeScope = { employeeIds: string[]; dates: DateStr[] };

/** Re-plan only the people and weeks in the scope. Returns a new list of entries. */
export function repairRoster(input: EngineInput, previous: RosterEntry[], scope: ChangeScope): RosterEntry[] {
  const ctx = buildContext(input);
  const plan = planFromEntries(previous);
  const allDates = monthDates(input.month);
  const employeeIds = [...scope.employeeIds];

  // Drop entries for employees who are no longer active.
  for (const key of Object.keys(plan)) {
    if (!ctx.employeeById[plan[key].employeeId]) delete plan[key];
  }
  // New employees get a full month and join the scope.
  for (const employee of ctx.employees) {
    if (plan[planKey(employee.id, allDates[0])]) continue;
    for (const date of allDates) plan[planKey(employee.id, date)] = initialEntry(ctx, employee.id, date);
    if (!employeeIds.includes(employee.id)) employeeIds.push(employee.id);
  }

  // Work in whole weeks, because the weekly-off rule is per week. The week AFTER each affected week
  // is included too: moving an off later can make the next week's run of working days too long.
  const scopeDates = new Set(scope.dates);
  const allWeeks = monthWeeks(input.month);
  const weeks = allWeeks.filter((w, i) => {
    const touched = w.days.some((d) => scopeDates.has(d));
    const weekBeforeTouched = i > 0 && allWeeks[i - 1].days.some((d) => scopeDates.has(d));
    return touched || weekBeforeTouched;
  });
  const affectedDates: DateStr[] = [];
  for (const week of weeks) affectedDates.push(...week.days);

  // Remember current weekly offs so the picker can keep them where they still work (stability).
  const previousOffs = new Set<string>();
  for (const id of employeeIds) {
    for (const date of affectedDates) {
      const entry = plan[planKey(id, date)];
      if (entry && entry.status === "WEEKLY_OFF" && !entry.locked) previousOffs.add(planKey(id, date));
    }
  }

  // Reset the scoped people's unlocked days to their fixed status, then re-pick offs and tasks.
  for (const id of employeeIds) {
    for (const date of affectedDates) {
      const existing = plan[planKey(id, date)];
      if (existing && existing.locked) continue;
      plan[planKey(id, date)] = initialEntry(ctx, id, date);
    }
  }
  assignWeeklyOffs(ctx, plan, weeks, allDates, employeeIds, previousOffs);
  assignTasks(ctx, plan, affectedDates);

  return entriesFromPlan(ctx, plan);
}

/** Work out which employees and dates a change between two inputs can affect. */
export function scopeOfChange(oldInput: EngineInput, newInput: EngineInput): ChangeScope {
  const allDates = monthDates(newInput.month);
  const employeeIds = new Set<string>();
  const dates = new Set<DateStr>();
  const changedBpIds = new Set<string>();

  const addRange = (start: DateStr, end: DateStr) => {
    for (const d of allDates) if (d >= start && d <= end) dates.add(d);
  };
  const addWholeMonth = () => {
    for (const d of allDates) dates.add(d);
  };

  // Leaves: added, removed or edited.
  for (const id of changedIds(oldInput.leaves, newInput.leaves)) {
    for (const leave of [...oldInput.leaves, ...newInput.leaves]) {
      if (leave.id !== id) continue;
      employeeIds.add(leave.employeeId);
      addRange(leave.startDate, leave.endDate);
    }
  }
  // Employees: preferences, load limit, active flag, pod.
  for (const id of changedIds(oldInput.employees, newInput.employees)) {
    employeeIds.add(id);
    addWholeMonth();
  }
  // Brand-process rules, coverage overrides and assignments.
  for (const id of changedIds(oldInput.brandProcesses, newInput.brandProcesses)) changedBpIds.add(id);
  for (const id of changedIds(oldInput.overrides, newInput.overrides)) {
    for (const o of [...oldInput.overrides, ...newInput.overrides]) {
      if (o.id === id) changedBpIds.add(o.brandProcessId);
    }
  }
  for (const id of changedIds(oldInput.assignments, newInput.assignments)) {
    for (const a of [...oldInput.assignments, ...newInput.assignments]) {
      if (a.id === id) changedBpIds.add(a.brandProcessId);
    }
  }
  // Brands switched on/off affect all their processes.
  for (const id of changedIds(oldInput.brands, newInput.brands)) {
    for (const bp of [...oldInput.brandProcesses, ...newInput.brandProcesses]) {
      if (bp.brandId === id) changedBpIds.add(bp.id);
    }
  }
  if (changedBpIds.size > 0) {
    addWholeMonth();
    const oldCtx = buildContext(oldInput);
    const newCtx = buildContext(newInput);
    for (const bpId of changedBpIds) {
      for (const id of trainedIds(oldCtx, bpId)) employeeIds.add(id);
      for (const id of trainedIds(newCtx, bpId)) employeeIds.add(id);
    }
  }
  // Roster rules (e.g. max days in a row): everyone, whole month.
  if (JSON.stringify(oldInput.rules) !== JSON.stringify(newInput.rules)) {
    for (const e of newInput.employees) employeeIds.add(e.id);
    addWholeMonth();
  }
  // Holidays: everyone, on the changed dates.
  const oldHolidays = new Set(oldInput.holidays.map((h) => h.date));
  const newHolidays = new Set(newInput.holidays.map((h) => h.date));
  for (const d of allDates) {
    if (oldHolidays.has(d) !== newHolidays.has(d)) {
      dates.add(d);
      for (const e of newInput.employees) employeeIds.add(e.id);
    }
  }

  // Previous month re-planned: if it now gives (or no longer gives) someone the off of the
  // split first week, this month must take that off away (or add one) in that week.
  const firstWeek = monthWeeks(newInput.month)[0];
  if (startsLastMonth(firstWeek)) {
    const oldPrevious = groupByEmployee(oldInput.previousEntries ?? []);
    const newPrevious = groupByEmployee(newInput.previousEntries ?? []);
    for (const employee of newInput.employees) {
      const before = previousWeekState(oldPrevious[employee.id] ?? [], firstWeek);
      const after = previousWeekState(newPrevious[employee.id] ?? [], firstWeek);
      if (before !== after) {
        employeeIds.add(employee.id);
        for (const d of firstWeek.days) dates.add(d);
      }
    }
  }

  // Colleagues who share a process with an affected person may need to move their own
  // weekly off to cover, so they join the scope too.
  const ctx = buildContext(newInput);
  for (const id of [...employeeIds]) {
    const bps = [...(ctx.primaryBpIdsByEmployee[id] ?? []), ...(ctx.backupBpIdsByEmployee[id] ?? [])];
    for (const bpId of bps) {
      for (const colleagueId of trainedIds(ctx, bpId)) employeeIds.add(colleagueId);
    }
  }

  return { employeeIds: [...employeeIds], dates: allDates.filter((d) => dates.has(d)) };
}

/** What-if: apply a change to a copy of the roster and report the difference. Saves nothing. */
export function previewChange(
  oldInput: EngineInput,
  newInput: EngineInput,
  entries: RosterEntry[],
): ChangePreview {
  const before = validateRoster(oldInput, entries);
  const scope = scopeOfChange(oldInput, newInput);
  const repaired = scope.dates.length > 0 ? repairRoster(newInput, entries, scope) : entries;
  const after = validateRoster(newInput, repaired);

  const beforeIds = new Set(before.map((c) => c.id));
  const afterIds = new Set(after.map((c) => c.id));
  const newConflicts: Conflict[] = after.filter((c) => !beforeIds.has(c.id));
  const resolvedConflicts: Conflict[] = before.filter((c) => !afterIds.has(c.id));

  const oldByKey: Record<string, RosterEntry> = {};
  for (const e of entries) oldByKey[planKey(e.employeeId, e.date)] = e;
  const changedEntries: { before: RosterEntry; after: RosterEntry }[] = [];
  for (const e of repaired) {
    const old = oldByKey[planKey(e.employeeId, e.date)];
    if (old && sameDay(old, e)) continue;
    if (old) changedEntries.push({ before: old, after: e });
  }

  return { before, after, newConflicts, resolvedConflicts, changedEntries, entries: repaired };
}

function sameDay(a: RosterEntry, b: RosterEntry): boolean {
  if (a.status !== b.status || a.tasks.length !== b.tasks.length) return false;
  const tasksA = a.tasks.map((t) => `${t.brandProcessId}:${t.isBackupCover}`).sort().join(",");
  const tasksB = b.tasks.map((t) => `${t.brandProcessId}:${t.isBackupCover}`).sort().join(",");
  return tasksA === tasksB;
}

/** Ids of items that were added, removed or edited between two lists. */
function changedIds(oldList: { id: string }[], newList: { id: string }[]): string[] {
  const oldById: Record<string, string> = {};
  for (const item of oldList) oldById[item.id] = JSON.stringify(item);
  const newById: Record<string, string> = {};
  for (const item of newList) newById[item.id] = JSON.stringify(item);

  const ids: string[] = [];
  for (const id of Object.keys(oldById)) if (oldById[id] !== newById[id]) ids.push(id);
  for (const id of Object.keys(newById)) if (!(id in oldById)) ids.push(id);
  return ids;
}
