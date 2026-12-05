// STEP 3 - Weekly offs.
// Every employee gets one weekly off per week (HARD). WHICH day is chosen by giving every
// candidate day a "cost" and picking the cheapest one:
//
//   +100  for each required slot that would be left uncovered if this person is off (HARD rule)
//   +100  for each working day in a row beyond the limit before this day (HARD rule, streak.ts)
//   +5    for each of their processes that would need a backup that day
//   +10   if it is not their preferred day (SOFT rule)
//   +1    per day before their preferred day (so the preferred day stays reachable next week
//         without too many days in a row: e.g. a Sunday-preferrer gets Saturday, not Monday)
//   +3    per Sunday off they already had this month (fairness: share Sundays around)
//   +2    per pod-mate already off that day (spread offs so backups stay available)
//   -15   if none of their own processes run that day (an idle day is the natural day off)
//   -20   (repair only) if it was already their weekly off before the change: keep plans stable
//
// Because 100 is much bigger than the rest, the HARD rules (coverage, days in a row) always beat a
// preference or stability. If two HARD rules clash, the day with fewer HARD problems wins.
// Order each week: people with no backup on a process choose first (coverage), then everyone else
// with the fewest Sunday offs so far first (fairness), then the harder-to-schedule person.
import { dayName, formatDay, weekdayOf } from "./dates";
import { primaryDutiesOn, requiredStaff, type Week } from "./calendar";
import { startsLastMonth, weekNeedsOff } from "./continuity";
import { workStreakBefore } from "./streak";
import {
  bpLabel,
  isWorking,
  planKey,
  trainedIds,
  type EngineContext,
  type Plan,
} from "./context";
import type { DateStr, Employee } from "./types";

export const COST = {
  UNCOVERED: 100,
  TOO_MANY_IN_A_ROW: 100,
  NEEDS_BACKUP: 5,
  NOT_PREFERRED: 10,
  DAYS_BEFORE_PREFERRED: 1,
  SUNDAY_FAIRNESS: 3,
  POD_CROWDING: 2,
  NO_DUTY_BONUS: -15,
  KEEP_PREVIOUS: -20,
};

type DayScore = {
  date: DateStr;
  cost: number;
  uncoveredBpIds: string[]; // would have nobody (or too few) if this person is off
  backupBpIds: string[]; // would need a backup if this person is off
  preferred: boolean;
  noDuty: boolean;
  streakBefore: number; // working days in a row right before this day
  daysOverLimit: number; // how far that streak goes past the limit (0 = fine)
};

/** Score one candidate day off for one employee, given the plan so far. */
export function scoreDayOff(
  ctx: EngineContext,
  plan: Plan,
  employee: Employee,
  date: DateStr,
  sundayOffsSoFar: number,
): DayScore {
  const score: DayScore = {
    date,
    cost: 0,
    uncoveredBpIds: [],
    backupBpIds: [],
    preferred: false,
    noDuty: false,
    streakBefore: 0,
    daysOverLimit: 0,
  };
  const weekday = weekdayOf(date);

  // 1. Coverage: for every brand-process this person can cover (primary or backup),
  //    how many slots would go unfilled if they took this day off?
  const primaryBps = ctx.primaryBpIdsByEmployee[employee.id] ?? [];
  const backupBps = ctx.backupBpIdsByEmployee[employee.id] ?? [];
  for (const bpId of [...primaryBps, ...backupBps]) {
    const needed = requiredStaff(ctx, bpId, date);
    if (needed === 0) continue;

    let othersWorking = 0;
    for (const otherId of trainedIds(ctx, bpId)) {
      if (otherId !== employee.id && isWorking(plan, otherId, date)) othersWorking++;
    }
    const uncoveredIfOff = Math.max(0, needed - othersWorking);
    const uncoveredIfOn = Math.max(0, needed - (othersWorking + 1));
    const extraGaps = uncoveredIfOff - uncoveredIfOn;

    if (extraGaps > 0) {
      score.cost += COST.UNCOVERED * extraGaps;
      score.uncoveredBpIds.push(bpId);
    } else if (primaryBps.includes(bpId)) {
      // Still covered, but is it only covered thanks to a backup?
      let otherPrimariesWorking = 0;
      for (const otherId of ctx.primaryIdsByBp[bpId] ?? []) {
        if (otherId !== employee.id && isWorking(plan, otherId, date)) otherPrimariesWorking++;
      }
      if (otherPrimariesWorking < needed) {
        score.cost += COST.NEEDS_BACKUP;
        score.backupBpIds.push(bpId);
      }
    }
  }

  // 1b. Days in a row (HARD): if this is the off day, how long was the run of work before it?
  //     A later day off means a longer run; past the limit, each extra day costs like a gap.
  score.streakBefore = workStreakBefore(ctx, plan, employee.id, date);
  score.daysOverLimit = Math.max(0, score.streakBefore - ctx.input.rules.maxConsecutiveWorkDays);
  score.cost += COST.TOO_MANY_IN_A_ROW * score.daysOverLimit;

  // 2. Preference (SOFT). Not the preferred day: the closer before it, the better.
  if (employee.preferredOffDays.length > 0) {
    if (employee.preferredOffDays.includes(weekday)) score.preferred = true;
    else {
      score.cost += COST.NOT_PREFERRED;
      score.cost += COST.DAYS_BEFORE_PREFERRED * daysUntilPreferred(employee.preferredOffDays, weekday);
    }
  }

  // 3. Fairness: share Sunday offs around.
  if (weekday === 0) score.cost += COST.SUNDAY_FAIRNESS * sundayOffsSoFar;

  // 4. Spread offs inside the pod so backups stay available (pod-mates only, from the index).
  for (const other of ctx.employeesByPod[employee.podId] ?? []) {
    if (other.id === employee.id) continue;
    const entry = plan[planKey(other.id, date)];
    if (entry && entry.status === "WEEKLY_OFF") score.cost += COST.POD_CROWDING;
  }

  // 5. A day when none of their own processes run is the natural day off.
  if (primaryBps.length > 0 && primaryDutiesOn(ctx, employee.id, date).length === 0) {
    score.cost += COST.NO_DUTY_BONUS;
    score.noDuty = true;
  }

  return score;
}

/**
 * Days from this weekday forward to the nearest preferred weekday, in Monday-Sunday week order.
 * Prefers Sunday: Saturday -> 1, Monday -> 6. Prefers Wednesday: Tuesday -> 1, Thursday -> 6.
 */
function daysUntilPreferred(preferredOffDays: number[], weekday: number): number {
  let best = 7;
  for (const preferred of preferredOffDays) {
    const days = (preferred - weekday + 7) % 7; // 0..6, counting forward through the week
    if (days > 0 && days < best) best = days;
  }
  return best;
}

/** How many Sunday weekly offs this employee already has before the given date. */
function sundayOffsBefore(plan: Plan, employeeId: string, beforeDate: DateStr, dates: DateStr[]): number {
  let count = 0;
  for (const date of dates) {
    if (date >= beforeDate) break;
    const entry = plan[planKey(employeeId, date)];
    if (entry && entry.status === "WEEKLY_OFF" && weekdayOf(date) === 0) count++;
  }
  return count;
}

/**
 * Choose and record one weekly off for an employee in one week.
 * Skips the week if it already has a weekly off (e.g. set by the manager) or has no free day.
 */
export function pickWeeklyOff(
  ctx: EngineContext,
  plan: Plan,
  employee: Employee,
  week: Week,
  allDates: DateStr[],
  previousOffs?: Set<string>,
): void {
  // Does this month owe them an off in this week? (Split weeks: see continuity.ts.)
  if (!weekNeedsOff(ctx, employee.id, week)) return;

  const candidates: DateStr[] = [];
  for (const date of week.days) {
    const entry = plan[planKey(employee.id, date)];
    if (!entry) continue;
    if (entry.status === "WEEKLY_OFF") return; // already has one (manager's choice)
    if (entry.status === "WORK" && !entry.locked) candidates.push(date);
  }
  if (candidates.length === 0) return; // whole week is leave/holiday/locked

  const sundayOffs = sundayOffsBefore(plan, employee.id, week.monday, allDates);
  const scores = candidates.map((date) => scoreDayOff(ctx, plan, employee, date, sundayOffs));
  let keptPrevious = false;
  if (previousOffs) {
    for (const s of scores) {
      if (previousOffs.has(planKey(employee.id, s.date))) s.cost += COST.KEEP_PREVIOUS;
    }
  }

  // Cheapest day wins. Ties: preferred day first, then the earlier date.
  let best = scores[0];
  for (const s of scores) {
    if (s.cost < best.cost) best = s;
    else if (s.cost === best.cost && s.preferred && !best.preferred) best = s;
  }

  if (previousOffs && previousOffs.has(planKey(employee.id, best.date))) keptPrevious = true;

  const entry = plan[planKey(employee.id, best.date)];
  entry.status = "WEEKLY_OFF";
  entry.tasks = [];
  entry.reason = explainChoice(ctx, employee, best, scores);
  const hadPreviousOff = previousOffs !== undefined && week.days.some((d) => previousOffs.has(planKey(employee.id, d)));
  if (hadPreviousOff && !keptPrevious) {
    entry.reason = `Weekly off moved here after a roster change. ${entry.reason}`;
  }
  // A short split week normally gets no off; say why this one does.
  if (startsLastMonth(week) && !week.getsWeeklyOff) {
    entry.reason = `${entry.reason} Last month's roster gave no weekly off in this week, so it is given here.`;
  }
}

/** Plain-English reason for the chosen day (USP: explainable roster). */
function explainChoice(ctx: EngineContext, employee: Employee, best: DayScore, scores: DayScore[]): string {
  const day = dayName(weekdayOf(best.date));
  const labels = (ids: string[]) => ids.map((id) => bpLabel(ctx, id)).join(", ");

  if (best.uncoveredBpIds.length > 0) {
    return (
      `Weekly off on ${formatDay(best.date)}. Every day this week leaves a gap if they are off, ` +
      `so the least harmful day was chosen: ${labels(best.uncoveredBpIds)} will be uncovered. ` +
      `Flagged for the manager.`
    );
  }
  const limit = ctx.input.rules.maxConsecutiveWorkDays;
  if (best.daysOverLimit > 0) {
    return (
      `Weekly off on ${formatDay(best.date)}, after ${best.streakBefore} working days in a row (limit ${limit}). ` +
      `No earlier day this week was possible without another HARD problem. Flagged for the manager.`
    );
  }
  if (best.preferred) {
    return `Weekly off on their preferred day (${day}).`;
  }

  const prefs = employee.preferredOffDays;
  let preferenceNote = "";
  if (prefs.length > 0) {
    const prefNames = prefs.map(dayName).join("/");
    const preferredScores = scores.filter((s) => s.preferred);
    if (preferredScores.length === 0) {
      preferenceNote = `Preferred ${prefNames} is not available this week (leave, holiday or a fixed shift).`;
    } else {
      const p = preferredScores[0];
      if (p.uncoveredBpIds.length > 0) {
        preferenceNote = `Preferred ${prefNames} was not used: a ${dayName(weekdayOf(p.date))} off would leave ${labels(p.uncoveredBpIds)} uncovered.`;
      } else if (p.daysOverLimit > 0) {
        preferenceNote = `Preferred ${prefNames} was not used: it would mean ${p.streakBefore} working days in a row (limit ${limit}).`;
      } else if (p.backupBpIds.length > best.backupBpIds.length) {
        preferenceNote = `Preferred ${prefNames} was not used: it would need a backup for ${labels(p.backupBpIds)}.`;
      } else {
        preferenceNote = `Preferred ${prefNames} was not used, to balance Sunday offs and keep backups available in the pod.`;
      }
    }
  }

  let main: string;
  if (best.noDuty) {
    main = `Weekly off on ${day}: none of their processes run that day.`;
  } else if (best.backupBpIds.length > 0) {
    main = `Weekly off on ${day}: a backup covers ${labels(best.backupBpIds)} that day.`;
  } else {
    main = `Weekly off on ${day}: all their processes stay covered.`;
  }
  return preferenceNote ? `${main} ${preferenceNote}` : main;
}

/**
 * How hard an employee is to schedule. Higher = choose first.
 * Sole agents with no backup are the hardest, then sole agents, then everyone else.
 */
function constraintScore(ctx: EngineContext, employee: Employee): number {
  let score = 0;
  for (const bpId of ctx.primaryBpIdsByEmployee[employee.id] ?? []) {
    const primaries = ctx.primaryIdsByBp[bpId] ?? [];
    const backups = ctx.backupIdsByBp[bpId] ?? [];
    const daysPerWeek = ctx.brandProcessById[bpId].operatingWeekdays.length;
    if (primaries.length === 1 && backups.length === 0) score += 100;
    else if (primaries.length === 1) score += 10;
    score += daysPerWeek;
  }
  return score;
}

/** 1 if this employee is the only person trained on at least one of their processes, else 0. */
function noBackupTier(ctx: EngineContext, employee: Employee): number {
  for (const bpId of ctx.primaryBpIdsByEmployee[employee.id] ?? []) {
    const primaries = ctx.primaryIdsByBp[bpId] ?? [];
    const backups = ctx.backupIdsByBp[bpId] ?? [];
    if (primaries.length === 1 && backups.length === 0) return 1;
  }
  return 0;
}

/** Assign weekly offs week by week. Pass employeeIds to limit it to some employees (repair). */
export function assignWeeklyOffs(
  ctx: EngineContext,
  plan: Plan,
  weeks: Week[],
  allDates: DateStr[],
  employeeIds?: string[],
  previousOffs?: Set<string>,
): void {
  let employees = ctx.employees;
  if (employeeIds) {
    const wanted = new Set(employeeIds);
    employees = employees.filter((e) => wanted.has(e.id));
  }

  const ordered = [...employees].sort((a, b) => {
    const diff = constraintScore(ctx, b) - constraintScore(ctx, a);
    return diff !== 0 ? diff : a.code.localeCompare(b.code);
  });

  for (const week of weeks) {
    // Who chooses first this week:
    //   1. People who are the only one trained on a process (no backup). If they chose late, the
    //      only safe day might be gone and a client would be left uncovered.
    //   2. Everyone else, fewest Sunday offs so far first (fairness: Sundays rotate around the team).
    //   3. Ties: the harder-to-schedule person first, then by employee code (deterministic).
    const sundaysSoFar: Record<string, number> = {};
    for (const e of ordered) sundaysSoFar[e.id] = sundayOffsBefore(plan, e.id, week.monday, allDates);
    const weekOrder = [...ordered].sort((a, b) => {
      const tierDiff = noBackupTier(ctx, b) - noBackupTier(ctx, a);
      if (tierDiff !== 0) return tierDiff;
      const sundayDiff = sundaysSoFar[a.id] - sundaysSoFar[b.id];
      if (sundayDiff !== 0) return sundayDiff;
      const diff = constraintScore(ctx, b) - constraintScore(ctx, a);
      return diff !== 0 ? diff : a.code.localeCompare(b.code);
    });

    for (const employee of weekOrder) {
      pickWeeklyOff(ctx, plan, employee, week, allDates, previousOffs);
    }
  }
}
