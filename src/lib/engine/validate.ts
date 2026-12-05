// STEP 5 - Validation (the source of truth).
// Re-checks a roster from scratch against every rule. It never trusts the generator: it runs
// after generating, after every manual edit and after every change.
//
// HARD (must hold): coverage, staffing minimum, load limit, leave, training, one rest day a week,
//      at most N working days in a row (streak.ts).
// SOFT (preference): preferred weekly-off day.
// INFO (worth knowing): holiday worked (comp-off earned), pending leave requests,
//      comp-offs earned last month and not taken yet.
import { formatDay, dayName, monthDates, weekdayOf } from "./dates";
import { monthWeeks, requiredStaff } from "./calendar";
import { statusWords, uniqueBpIds } from "./assign";
import { scoreDayOff } from "./weeklyOff";
import { checkCarriedCompOffs, previousEntriesInWeek, weekNeedsOff } from "./continuity";
import { checkWorkStreaks } from "./streak";
import {
  approvedLeaveOn,
  bpLabel,
  buildContext,
  employeeName,
  planFromEntries,
  planKey,
  trainedIds,
  type EngineContext,
  type Plan,
} from "./context";
import type { Conflict, DateStr, Employee, EngineInput, RosterEntry, Suggestion } from "./types";

export function validateRoster(input: EngineInput, entries: RosterEntry[]): Conflict[] {
  const ctx = buildContext(input);
  const plan = planFromEntries(entries);
  const dates = monthDates(input.month);
  const conflicts: Conflict[] = [];

  checkCoverage(ctx, plan, dates, conflicts);
  checkEntries(ctx, plan, dates, conflicts);
  checkWeeklyRest(ctx, plan, conflicts);
  checkWorkStreaks(ctx, plan, conflicts);
  checkPreferences(ctx, plan, conflicts);
  checkPendingLeaves(ctx, plan, dates, conflicts);
  checkCarriedCompOffs(ctx, plan, conflicts);

  return sortConflicts(conflicts);
}

// ---------- Coverage: every required slot filled? ----------

function checkCoverage(ctx: EngineContext, plan: Plan, dates: DateStr[], out: Conflict[]): void {
  // One pass over the roster: "brandProcessId|date" -> ids of the working people covering it.
  // (Instead of scanning the whole team for every brand-process on every day.)
  const coveringByKey: Record<string, string[]> = {};
  for (const employee of ctx.employees) {
    for (const date of dates) {
      const entry = plan[planKey(employee.id, date)];
      if (!entry || entry.status !== "WORK") continue;
      for (const bpId of uniqueBpIds(entry)) {
        const key = `${bpId}|${date}`;
        if (!coveringByKey[key]) coveringByKey[key] = [];
        coveringByKey[key].push(employee.id);
      }
    }
  }

  for (const bp of ctx.activeBrandProcesses) {
    for (const date of dates) {
      const needed = requiredStaff(ctx, bp.id, date);
      if (needed === 0) continue;

      const coveringIds = coveringByKey[`${bp.id}|${date}`] ?? [];
      if (coveringIds.length >= needed) continue;

      const label = bpLabel(ctx, bp.id);
      const trained = trainedIds(ctx, bp.id);
      const whereabouts = trained
        .filter((id) => !coveringIds.includes(id))
        .map((id) => {
          const entry = plan[planKey(id, date)];
          if (!entry) return `${employeeName(ctx, id)}: not rostered`;
          if (entry.status === "WORK") return `${employeeName(ctx, id)}: working, at load limit or busy`;
          return `${employeeName(ctx, id)}: ${statusWords(entry.status)}`;
        });

      const isGap = coveringIds.length === 0;
      let message =
        `${label} needs ${needed} on ${formatDay(date)} but has ${coveringIds.length}.` +
        (trained.length === 0
          ? " Nobody is assigned to this process."
          : whereabouts.length > 0
            ? ` ${whereabouts.join("; ")}.`
            : "");
      if (trained.length === 1) message += " This is a single-resource process with no trained backup.";

      out.push({
        id: `${isGap ? "COVERAGE_GAP" : "UNDERSTAFFED"}|${bp.id}|${date}`,
        severity: "HARD",
        type: isGap ? "COVERAGE_GAP" : "UNDERSTAFFED",
        date,
        brandProcessId: bp.id,
        employeeIds: trained,
        message,
        suggestions: coverageSuggestions(ctx, plan, bp.id, date, coveringIds),
      });
    }
  }
}

/** Ranked ways to fill a gap: assign a working backup, move someone's weekly off, or train someone. */
function coverageSuggestions(
  ctx: EngineContext,
  plan: Plan,
  bpId: string,
  date: DateStr,
  coveringIds: string[],
): Suggestion[] {
  const suggestions: Suggestion[] = [];
  const label = bpLabel(ctx, bpId);
  const brandPodId = ctx.brandById[ctx.brandProcessById[bpId].brandId]?.podId;

  // 1. Trained colleagues who are working that day and have spare capacity.
  for (const id of trainedIds(ctx, bpId)) {
    if (coveringIds.includes(id)) continue;
    const employee = ctx.employeeById[id];
    const entry = plan[planKey(id, date)];
    if (!employee || !entry || entry.status !== "WORK") continue;
    if (entry.tasks.length >= employee.maxDailyLoad) continue;
    suggestions.push({
      kind: "ASSIGN_BACKUP",
      employeeId: id,
      date,
      brandProcessId: bpId,
      text: `Assign ${employee.name} (working, load ${entry.tasks.length}/${employee.maxDailyLoad}) to ${label}.`,
    });
  }

  // 2. Trained colleagues on weekly off that day: move their off, but only if there is another
  //    day this week they can be off WITHOUT creating a new gap (otherwise it just moves the problem).
  for (const id of trainedIds(ctx, bpId)) {
    const employee = ctx.employeeById[id];
    const entry = plan[planKey(id, date)];
    if (!employee || !entry || entry.status !== "WEEKLY_OFF" || entry.locked) continue;
    const alternative = safeAlternativeOffDay(ctx, plan, employee, date);
    if (!alternative) continue;
    suggestions.push({
      kind: "MOVE_WEEKLY_OFF",
      employeeId: id,
      date,
      brandProcessId: bpId,
      text: `Move ${employee.name}'s weekly off to another day (e.g. ${formatDay(alternative)}, still fully covered) so they can cover ${label}.`,
    });
  }

  // 3. Fewer than two trained people: cross-train someone from the brand's pod with the lightest load.
  const trained = trainedIds(ctx, bpId);
  if (trained.length < 2) {
    const podMates = brandPodId ? (ctx.employeesByPod[brandPodId] ?? []) : [];
    const candidates = podMates
      .filter((e) => !trained.includes(e.id))
      .map((e) => ({
        employee: e,
        assignments:
          (ctx.primaryBpIdsByEmployee[e.id] ?? []).length + (ctx.backupBpIdsByEmployee[e.id] ?? []).length,
      }))
      .sort((a, b) => a.assignments - b.assignments || a.employee.code.localeCompare(b.employee.code))
      .slice(0, 2);
    for (const c of candidates) {
      suggestions.push({
        kind: "TRAIN_BACKUP",
        employeeId: c.employee.id,
        brandProcessId: bpId,
        text: `Train ${c.employee.name} as a backup for ${label} (same pod, ${c.assignments} current assignments).`,
      });
    }
  }

  // 4. Nobody can be assigned directly: a human decision is needed.
  if (!suggestions.some((s) => s.kind === "ASSIGN_BACKUP")) {
    suggestions.push({
      kind: "MANAGER_DECISION",
      date,
      brandProcessId: bpId,
      text: `No one can be assigned automatically. Approve overtime for a trained person, or agree reduced cover with the client for ${formatDay(date)}.`,
    });
  }
  return suggestions;
}

/** Another day in the same week this employee could be off without leaving any gap, or null. */
function safeAlternativeOffDay(ctx: EngineContext, plan: Plan, employee: Employee, offDate: DateStr): DateStr | null {
  const week = monthWeeks(ctx.input.month).find((w) => w.days.includes(offDate));
  if (!week) return null;
  // Pretend they work on their current off day, then test every other working day of the week.
  // The pretend change is made in place and always undone (no copy of the whole roster).
  const offKey = planKey(employee.id, offDate);
  const original = plan[offKey];
  plan[offKey] = { ...original, status: "WORK" };
  try {
    for (const date of week.days) {
      if (date === offDate) continue;
      const entry = plan[planKey(employee.id, date)];
      if (!entry || entry.status !== "WORK" || entry.locked) continue;
      if (scoreDayOff(ctx, plan, employee, date, 0).uncoveredBpIds.length === 0) return date;
    }
    return null;
  } finally {
    plan[offKey] = original; // undo the pretend change
  }
}

// ---------- Per-entry checks: load, leave, training, holidays ----------

function checkEntries(ctx: EngineContext, plan: Plan, dates: DateStr[], out: Conflict[]): void {
  for (const employee of ctx.employees) {
    for (const date of dates) {
      const entry = plan[planKey(employee.id, date)];
      if (!entry || entry.status !== "WORK") continue;

      if (entry.tasks.length > employee.maxDailyLoad) {
        out.push({
          id: `OVERLOAD|${employee.id}|${date}`,
          severity: "HARD",
          type: "OVERLOAD",
          date,
          employeeIds: [employee.id],
          message: `${employee.name} covers ${entry.tasks.length} brand-processes on ${formatDay(date)}; the limit is ${employee.maxDailyLoad}.`,
          suggestions: [
            {
              kind: "MANAGER_DECISION",
              date,
              employeeId: employee.id,
              text: "Move one of these processes to a trained backup, or raise this employee's daily limit.",
            },
          ],
        });
      }

      if (approvedLeaveOn(ctx, employee.id, date)) {
        out.push({
          id: `WORKING_ON_LEAVE|${employee.id}|${date}`,
          severity: "HARD",
          type: "WORKING_ON_LEAVE",
          date,
          employeeIds: [employee.id],
          message: `${employee.name} is rostered to work on ${formatDay(date)} but has approved leave.`,
          suggestions: [
            {
              kind: "MANAGER_DECISION",
              date,
              employeeId: employee.id,
              text: "Regenerate or repair the roster so a backup covers this day.",
            },
          ],
        });
      }

      for (const task of entry.tasks) {
        if (!trainedIds(ctx, task.brandProcessId).includes(employee.id)) {
          out.push({
            id: `NOT_TRAINED|${employee.id}|${task.brandProcessId}|${date}`,
            severity: "HARD",
            type: "NOT_TRAINED",
            date,
            brandProcessId: task.brandProcessId,
            employeeIds: [employee.id],
            message: `${employee.name} covers ${bpLabel(ctx, task.brandProcessId)} on ${formatDay(date)} but is not assigned or trained on it.`,
            suggestions: [
              {
                kind: "TRAIN_BACKUP",
                employeeId: employee.id,
                brandProcessId: task.brandProcessId,
                text: `Add ${employee.name} as a backup for ${bpLabel(ctx, task.brandProcessId)}, or remove this task.`,
              },
            ],
          });
        }
      }

      const holidayName = ctx.holidayNameByDate[date];
      if (holidayName) {
        out.push({
          id: `HOLIDAY_WORKED|${employee.id}|${date}`,
          severity: "INFO",
          type: "HOLIDAY_WORKED",
          date,
          employeeIds: [employee.id],
          message: `${employee.name} works on ${holidayName} (${formatDay(date)}) and earns 1 comp-off (valid 30 days).`,
          suggestions: [],
        });
      }
    }
  }
}

// ---------- One rest day per week (HARD) ----------

function checkWeeklyRest(ctx: EngineContext, plan: Plan, out: Conflict[]): void {
  for (const week of monthWeeks(ctx.input.month)) {
    for (const employee of ctx.employees) {
      // Split weeks: the previous month's saved roster decides who owes the off (continuity.ts).
      if (!weekNeedsOff(ctx, employee.id, week)) continue;
      let hasRest = false;
      for (const date of week.days) {
        const entry = plan[planKey(employee.id, date)];
        if (entry && entry.status !== "WORK") hasRest = true;
      }
      // A leave or holiday at the end of last month also counts as rest for this week.
      for (const entry of previousEntriesInWeek(ctx.previousByEmployee[employee.id] ?? [], week)) {
        if (entry.status !== "WORK") hasRest = true;
      }
      if (hasRest) continue;
      out.push({
        id: `NO_WEEKLY_OFF|${employee.id}|${week.monday}`,
        severity: "HARD",
        type: "NO_WEEKLY_OFF",
        date: week.days[0],
        employeeIds: [employee.id],
        message: `${employee.name} has no day off in the week of ${formatDay(week.monday)}.`,
        suggestions: [
          {
            kind: "MANAGER_DECISION",
            employeeId: employee.id,
            text: "Give a weekly off on a day where a backup can cover their processes.",
          },
        ],
      });
    }
  }
}

// ---------- Preferences (SOFT), one summary per employee ----------

function checkPreferences(ctx: EngineContext, plan: Plan, out: Conflict[]): void {
  for (const employee of ctx.employees) {
    if (employee.preferredOffDays.length === 0) continue;
    const overridden: RosterEntry[] = [];
    for (const week of monthWeeks(ctx.input.month)) {
      for (const date of week.days) {
        const entry = plan[planKey(employee.id, date)];
        if (entry && entry.status === "WEEKLY_OFF" && !employee.preferredOffDays.includes(weekdayOf(date))) {
          overridden.push(entry);
        }
      }
    }
    if (overridden.length === 0) continue;
    const prefNames = employee.preferredOffDays.map(dayName).join("/");
    out.push({
      id: `PREFERENCE_OVERRIDDEN|${employee.id}`,
      severity: "SOFT",
      type: "PREFERENCE_OVERRIDDEN",
      date: overridden[0].date,
      employeeIds: [employee.id],
      message:
        `${employee.name} prefers ${prefNames} off, but got another day in ${overridden.length} week(s) ` +
        `(${overridden.map((e) => formatDay(e.date)).join(", ")}). Reason: ${overridden[0].reason}`,
      suggestions: [],
    });
  }
}

// ---------- Pending leave requests (INFO): what would approving them affect? ----------

function checkPendingLeaves(ctx: EngineContext, plan: Plan, dates: DateStr[], out: Conflict[]): void {
  for (const leave of ctx.input.leaves) {
    if (leave.status !== "PENDING" || !ctx.employeeById[leave.employeeId]) continue;
    const affected: string[] = [];
    for (const date of dates) {
      if (date < leave.startDate || date > leave.endDate) continue;
      const entry = plan[planKey(leave.employeeId, date)];
      if (!entry || entry.status !== "WORK") continue;
      for (const task of entry.tasks) {
        const label = bpLabel(ctx, task.brandProcessId);
        if (!affected.includes(label)) affected.push(label);
      }
    }
    if (affected.length === 0) continue;
    out.push({
      id: `PENDING_LEAVE|${leave.id}`,
      severity: "INFO",
      type: "PENDING_LEAVE",
      date: leave.startDate,
      employeeIds: [leave.employeeId],
      message:
        `${employeeName(ctx, leave.employeeId)} has a pending leave request (${formatDay(leave.startDate)}` +
        `${leave.endDate !== leave.startDate ? ` to ${formatDay(leave.endDate)}` : ""}). ` +
        `Approving it affects: ${affected.join(", ")}. Use the what-if preview before approving.`,
      suggestions: [],
    });
  }
}

// ---------- Ordering: HARD first, then SOFT, then INFO; by date within each ----------

const SEVERITY_ORDER = { HARD: 0, SOFT: 1, INFO: 2 };

function sortConflicts(conflicts: Conflict[]): Conflict[] {
  return conflicts.sort((a, b) => {
    const s = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
    if (s !== 0) return s;
    const d = (a.date ?? "").localeCompare(b.date ?? "");
    if (d !== 0) return d;
    return a.id.localeCompare(b.id);
  });
}
