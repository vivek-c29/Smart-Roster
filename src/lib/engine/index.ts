// Public entry point of the scheduling engine. The API routes only call functions from here.
//
//   generateRoster   - build a month from scratch (steps 1-5)
//   validateRoster   - check any roster against every rule
//   editEntry        - a manager's manual change to one day, then re-validate
//   applySuggestion  - one-click fix for a conflict suggestion
//   previewChange    - what-if: effect of a data change (e.g. new leave), nothing saved
//   repairRoster     - apply a data change by re-planning only what is affected
//   analyzeRisk      - single-point-of-failure report
//   employeeImpact   - per person: what breaks if they are away
//   coverageSummary  - needed vs covered per brand-process per day (for the UI)
//   fairnessReport   - Sunday/weekend offs, preferences honoured, backup load per person
import { monthDates } from "./dates";
import { monthWeeks, primaryDutiesOn } from "./calendar";
import { initialEntry } from "./availability";
import { assignWeeklyOffs } from "./weeklyOff";
import { assignTasks } from "./assign";
import { validateRoster } from "./validate";
import { previewChange, repairRoster, scopeOfChange } from "./repair";
import { analyzeRisk, employeeImpact } from "./risk";
import { coverageSummary } from "./coverage";
import { fairnessReport } from "./fairness";
import {
  bpLabel,
  buildContext,
  entriesFromPlan,
  planFromEntries,
  planKey,
  type Plan,
} from "./context";
import type { EngineInput, ManualEdit, RosterEntry, RosterResult, Suggestion } from "./types";

export { validateRoster, previewChange, repairRoster, scopeOfChange, analyzeRisk, employeeImpact, coverageSummary, fairnessReport };
export type { FairnessReport, FairnessRow } from "./fairness";
export type { CoverageCell, CoverageRow, CoverageSummary } from "./coverage";
export type { ChangeScope } from "./repair";
export * from "./types";

/** Build a whole month's roster from scratch, then validate it. */
export function generateRoster(input: EngineInput): RosterResult {
  const ctx = buildContext(input);
  const dates = monthDates(input.month);
  const plan: Plan = {};

  // Step 2: fixed unavailability (leave, comp-off, holidays); everything else starts as WORK.
  for (const employee of ctx.employees) {
    for (const date of dates) {
      plan[planKey(employee.id, date)] = initialEntry(ctx, employee.id, date);
    }
  }
  // Step 3: weekly offs (coverage-aware, preferences, fairness). Step 1 runs inside it.
  assignWeeklyOffs(ctx, plan, monthWeeks(input.month), dates);
  // Step 4: own duties, then backups for any shortage.
  assignTasks(ctx, plan, dates);

  const entries = entriesFromPlan(ctx, plan);
  // Step 5: independent validation.
  return { entries, conflicts: validateRoster(input, entries) };
}

/** A manager edits one employee-day. The entry is locked so later repairs keep it. */
export function editEntry(input: EngineInput, entries: RosterEntry[], edit: ManualEdit): RosterResult {
  const ctx = buildContext(input);
  const plan = planFromEntries(entries);
  const key = planKey(edit.employeeId, edit.date);
  const existing = plan[key];

  let tasks = edit.tasks ?? [];
  if (edit.status === "WORK" && edit.tasks === undefined) {
    tasks = primaryDutiesOn(ctx, edit.employeeId, edit.date).map((id) => ({
      brandProcessId: id,
      isBackupCover: false,
    }));
  }
  const taskNames = tasks.map((t) => bpLabel(ctx, t.brandProcessId)).join(", ");
  plan[key] = {
    employeeId: edit.employeeId,
    date: edit.date,
    status: edit.status,
    tasks: edit.status === "WORK" ? tasks : [],
    locked: true,
    reason:
      `Manual edit by the operations manager` +
      (existing ? ` (was ${existing.status.replace("_", " ").toLowerCase()})` : "") +
      (edit.status === "WORK" && taskNames ? `. Covers: ${taskNames}.` : "."),
  };

  const result = entriesFromPlan(ctx, plan);
  return { entries: result, conflicts: validateRoster(input, result) };
}

/**
 * One-click fix (USP 2). Supports:
 *   ASSIGN_BACKUP   - add the brand-process to a working colleague's day
 *   MOVE_WEEKLY_OFF - bring a colleague in on this day and re-pick their weekly off that week
 * TRAIN_BACKUP changes master data (a new assignment), so the API handles it and then calls repair.
 */
export function applySuggestion(input: EngineInput, entries: RosterEntry[], suggestion: Suggestion): RosterResult {
  const { employeeId, date, brandProcessId } = suggestion;
  if (!employeeId || !date || !brandProcessId) {
    return { entries, conflicts: validateRoster(input, entries) };
  }
  const ctx = buildContext(input);
  const plan = planFromEntries(entries);
  const entry = plan[planKey(employeeId, date)];
  if (!entry) return { entries, conflicts: validateRoster(input, entries) };

  const isPrimary = (ctx.primaryIdsByBp[brandProcessId] ?? []).includes(employeeId);
  const label = bpLabel(ctx, brandProcessId);

  if (suggestion.kind === "ASSIGN_BACKUP") {
    if (!entry.tasks.some((t) => t.brandProcessId === brandProcessId)) {
      entry.tasks.push({ brandProcessId, isBackupCover: !isPrimary });
    }
    entry.locked = true;
    entry.reason = `${entry.reason} Manually assigned to cover ${label}.`;
    const result = entriesFromPlan(ctx, plan);
    return { entries: result, conflicts: validateRoster(input, result) };
  }

  if (suggestion.kind === "MOVE_WEEKLY_OFF") {
    const tasks = primaryDutiesOn(ctx, employeeId, date).map((id) => ({ brandProcessId: id, isBackupCover: false }));
    if (!tasks.some((t) => t.brandProcessId === brandProcessId)) {
      tasks.push({ brandProcessId, isBackupCover: !isPrimary });
    }
    plan[planKey(employeeId, date)] = {
      employeeId,
      date,
      status: "WORK",
      tasks,
      locked: true,
      reason: `Weekly off moved by the operations manager so they can cover ${label}.`,
    };
    // Re-pick this person's weekly off for the rest of that week.
    const repaired = repairRoster(input, entriesFromPlan(ctx, plan), { employeeIds: [employeeId], dates: [date] });
    return { entries: repaired, conflicts: validateRoster(input, repaired) };
  }

  return { entries, conflicts: validateRoster(input, entries) };
}
