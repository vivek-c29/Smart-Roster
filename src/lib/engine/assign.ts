// STEP 4 - Task assignment.
// For each day:
//   a) every working employee takes their own PRIMARY processes that run that day;
//   b) if a process still has fewer people than it needs, the best available backup is added.
// Backup ranking: same pod as the brand > lowest load today > fewest backup covers this month > code.
// Anything still short is NOT hidden: the validator reports it as a HARD conflict.
import { primaryDutiesOn, requiredStaff } from "./calendar";
import {
  bpLabel,
  employeeName,
  planKey,
  trainedIds,
  type EngineContext,
  type Plan,
} from "./context";
import type { DateStr, RosterEntry } from "./types";

export function assignTasks(ctx: EngineContext, plan: Plan, dates: DateStr[]): void {
  const backupCovers = countBackupCovers(ctx, plan, dates);

  for (const date of dates) {
    // a) Own duties. Locked entries (manual edits) are left exactly as the manager set them.
    for (const employee of ctx.employees) {
      const entry = plan[planKey(employee.id, date)];
      if (!entry || entry.locked) continue;
      entry.tasks = [];
      if (entry.status !== "WORK") continue;
      for (const bpId of primaryDutiesOn(ctx, employee.id, date)) {
        entry.tasks.push({ brandProcessId: bpId, isBackupCover: false });
      }
    }

    // b) Fill shortages with backups. Count who covers each process today ONCE, then keep the
    //    count up to date as backups are added (instead of re-counting the whole team each time).
    const coveringCount = coverCountsOn(ctx, plan, date);
    for (const bp of ctx.activeBrandProcesses) {
      const needed = requiredStaff(ctx, bp.id, date);
      if (needed === 0) continue;
      let covering = coveringCount[bp.id] ?? 0;
      while (covering < needed) {
        const backupId = pickBackup(ctx, plan, bp.id, date, backupCovers);
        if (!backupId) break; // nobody available: the validator will flag the gap
        plan[planKey(backupId, date)].tasks.push({ brandProcessId: bp.id, isBackupCover: true });
        backupCovers[backupId] = (backupCovers[backupId] ?? 0) + 1;
        covering++;
      }
      coveringCount[bp.id] = covering;
    }

    // c) Write the reason for every working entry.
    for (const employee of ctx.employees) {
      const entry = plan[planKey(employee.id, date)];
      if (!entry || entry.locked || entry.status !== "WORK") continue;
      entry.reason = explainWorkDay(ctx, plan, entry);
    }
  }
}

/** For one date: brandProcessId -> how many working people cover it. One pass over the team. */
export function coverCountsOn(ctx: EngineContext, plan: Plan, date: DateStr): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const employee of ctx.employees) {
    const entry = plan[planKey(employee.id, date)];
    if (!entry || entry.status !== "WORK") continue;
    for (const bpId of uniqueBpIds(entry)) counts[bpId] = (counts[bpId] ?? 0) + 1;
  }
  return counts;
}

/** The brand-processes in an entry's tasks, each once (a manual edit could list one twice). */
export function uniqueBpIds(entry: RosterEntry): string[] {
  const ids: string[] = [];
  for (const task of entry.tasks) {
    if (!ids.includes(task.brandProcessId)) ids.push(task.brandProcessId);
  }
  return ids;
}

/** The best trained, working colleague with spare capacity, or null. */
export function pickBackup(
  ctx: EngineContext,
  plan: Plan,
  bpId: string,
  date: DateStr,
  backupCovers: Record<string, number>,
): string | null {
  const brandPodId = ctx.brandById[ctx.brandProcessById[bpId].brandId]?.podId;
  const candidates: { id: string; samePod: boolean; load: number; covers: number; code: string }[] = [];

  for (const id of trainedIds(ctx, bpId)) {
    const employee = ctx.employeeById[id];
    const entry = plan[planKey(id, date)];
    if (!employee || !entry) continue;
    if (entry.status !== "WORK" || entry.locked) continue;
    if (entry.tasks.some((t) => t.brandProcessId === bpId)) continue; // already on it
    if (entry.tasks.length >= employee.maxDailyLoad) continue; // load limit (HARD)
    candidates.push({
      id,
      samePod: employee.podId === brandPodId,
      load: entry.tasks.length,
      covers: backupCovers[id] ?? 0,
      code: employee.code,
    });
  }

  candidates.sort((a, b) => {
    if (a.samePod !== b.samePod) return a.samePod ? -1 : 1;
    if (a.load !== b.load) return a.load - b.load;
    if (a.covers !== b.covers) return a.covers - b.covers;
    return a.code.localeCompare(b.code);
  });
  return candidates.length > 0 ? candidates[0].id : null;
}

/** Backup covers already in the plan outside the dates being (re)assigned. */
function countBackupCovers(ctx: EngineContext, plan: Plan, dates: DateStr[]): Record<string, number> {
  const counts: Record<string, number> = {};
  const beingAssigned = new Set(dates);
  for (const entry of Object.values(plan)) {
    if (beingAssigned.has(entry.date) && !entry.locked) continue;
    for (const task of entry.tasks) {
      if (task.isBackupCover) counts[entry.employeeId] = (counts[entry.employeeId] ?? 0) + 1;
    }
  }
  return counts;
}

/** Plain-English reason for a working day (USP: explainable roster). */
function explainWorkDay(ctx: EngineContext, plan: Plan, entry: RosterEntry): string {
  const parts: string[] = [];

  const holidayName = ctx.holidayNameByDate[entry.date];
  if (holidayName) parts.push(`Works on ${holidayName} (open on holidays), earns 1 comp-off.`);

  const own = entry.tasks.filter((t) => !t.isBackupCover).map((t) => bpLabel(ctx, t.brandProcessId));
  if (own.length > 0) parts.push(`Own processes: ${own.join(", ")}.`);

  for (const task of entry.tasks.filter((t) => t.isBackupCover)) {
    const absent: string[] = [];
    for (const primaryId of ctx.primaryIdsByBp[task.brandProcessId] ?? []) {
      const primaryEntry = plan[planKey(primaryId, entry.date)];
      if (primaryEntry && primaryEntry.status !== "WORK") {
        absent.push(`${employeeName(ctx, primaryId)} is ${statusWords(primaryEntry.status)}`);
      }
    }
    const why = absent.length > 0 ? ` (${absent.join("; ")})` : " (extra staff needed today)";
    parts.push(`Covering ${bpLabel(ctx, task.brandProcessId)} as backup${why}.`);
  }

  if (entry.tasks.length === 0) {
    parts.push("Working day with no own process running today; available as a backup.");
  }
  return parts.join(" ");
}

export function statusWords(status: RosterEntry["status"]): string {
  switch (status) {
    case "WEEKLY_OFF":
      return "on weekly off";
    case "LEAVE":
      return "on leave";
    case "HOLIDAY":
      return "on a public holiday";
    case "COMP_OFF":
      return "on comp-off";
    default:
      return "working";
  }
}
