// Bridge between the database and the pure engine.
//   loadEngineInput(month)  - read everything the engine needs (DB rows -> EngineInput)
//   loadRosterEntries(month) - read a saved roster (DB rows -> RosterEntry[])
//   saveRoster(month, entries) - write a roster (RosterEntry[] -> DB rows)
import { prisma } from "./db";
import { addDays, monthDates } from "./engine/dates";
import { DEFAULT_MAX_CONSECUTIVE_WORK_DAYS } from "./engine/streak";
import type { EngineInput, MonthStr, RosterEntry } from "./engine/types";

export async function loadEngineInput(month: MonthStr): Promise<EngineInput> {
  // The 31 days before this month, so the engine can see how last month ended
  // (split weeks and comp-offs, see engine/continuity.ts).
  const monthStart = `${month}-01`;
  const lookBackStart = addDays(monthStart, -31);
  const allDates = monthDates(month);
  const monthEnd = allDates[allDates.length - 1];

  const [pods, employees, processes, brands, brandProcesses, overrides, assignments, holidays, leaves, previousRows, settings] =
    await Promise.all([
      prisma.pod.findMany({ orderBy: { name: "asc" } }),
      prisma.employee.findMany({ orderBy: { code: "asc" } }),
      prisma.process.findMany({ orderBy: { code: "asc" } }),
      prisma.brand.findMany({ orderBy: { name: "asc" } }),
      prisma.brandProcess.findMany(),
      prisma.coverageOverride.findMany(),
      prisma.assignment.findMany(),
      // Only what this month needs, so the load stays small however many years of data pile up:
      // holidays from the look-back window to month end (comp-offs need last month's holidays),
      // and leaves that overlap this month.
      prisma.holiday.findMany({ where: { date: { gte: lookBackStart, lte: monthEnd } }, orderBy: { date: "asc" } }),
      prisma.leave.findMany({
        where: { startDate: { lte: monthEnd }, endDate: { gte: monthStart } },
        orderBy: { startDate: "asc" },
      }),
      prisma.rosterEntry.findMany({
        where: { date: { gte: lookBackStart, lt: monthStart } },
        include: { tasks: true },
        orderBy: { date: "asc" },
      }),
      prisma.rosterSettings.findUnique({ where: { id: "default" } }),
    ]);

  return {
    month,
    pods: pods.map((p) => ({ id: p.id, name: p.name })),
    employees: employees.map((e) => ({
      id: e.id,
      code: e.code,
      name: e.name,
      podId: e.podId,
      isPodLead: e.isPodLead,
      maxDailyLoad: e.maxDailyLoad,
      preferredOffDays: e.preferredOffDays,
      active: e.active,
    })),
    processes: processes.map((p) => ({ id: p.id, code: p.code, name: p.name })),
    brands: brands.map((b) => ({ id: b.id, name: b.name, podId: b.podId, active: b.active })),
    brandProcesses: brandProcesses.map((bp) => ({
      id: bp.id,
      brandId: bp.brandId,
      processId: bp.processId,
      operatingWeekdays: bp.operatingWeekdays,
      openOnHolidays: bp.openOnHolidays,
      minStaff: bp.minStaff,
    })),
    overrides: overrides.map((o) => ({
      id: o.id,
      brandProcessId: o.brandProcessId,
      date: o.date,
      weekday: o.weekday,
      minStaff: o.minStaff,
    })),
    assignments: assignments.map((a) => ({
      id: a.id,
      employeeId: a.employeeId,
      brandProcessId: a.brandProcessId,
      role: a.role,
    })),
    holidays: holidays.map((h) => ({ date: h.date, name: h.name })),
    leaves: leaves.map((l) => ({
      id: l.id,
      employeeId: l.employeeId,
      startDate: l.startDate,
      endDate: l.endDate,
      type: l.type,
      status: l.status,
    })),
    previousEntries: previousRows.map(toRosterEntry),
    // No settings row yet (older database): use the default limit.
    rules: { maxConsecutiveWorkDays: settings ? settings.maxConsecutiveWorkDays : DEFAULT_MAX_CONSECUTIVE_WORK_DAYS },
  };
}

/** One saved database row -> the engine's RosterEntry shape. */
function toRosterEntry(e: {
  employeeId: string;
  date: string;
  status: RosterEntry["status"];
  reason: string;
  locked: boolean;
  tasks: { brandProcessId: string; isBackupCover: boolean }[];
}): RosterEntry {
  return {
    employeeId: e.employeeId,
    date: e.date,
    status: e.status,
    reason: e.reason,
    locked: e.locked,
    tasks: e.tasks.map((t) => ({ brandProcessId: t.brandProcessId, isBackupCover: t.isBackupCover })),
  };
}

/** The saved roster for a month, or null if none has been generated yet. */
export async function loadRosterEntries(month: MonthStr): Promise<RosterEntry[] | null> {
  const roster = await prisma.roster.findUnique({
    where: { month },
    include: { entries: { include: { tasks: true } } },
  });
  if (!roster) return null;
  return roster.entries.map(toRosterEntry);
}

/**
 * Replace a month's roster with these entries (one transaction, so a failure never leaves
 * half a roster). Each save bumps the version number.
 */
export async function saveRoster(month: MonthStr, entries: RosterEntry[]): Promise<void> {
  await prisma.$transaction(
    async (tx) => {
      const roster = await tx.roster.upsert({
        where: { month },
        create: { month },
        update: { version: { increment: 1 } },
      });
      await tx.rosterEntry.deleteMany({ where: { rosterId: roster.id } });

      // Bulk insert entries, then their tasks (two queries instead of ~1000).
      const created = await tx.rosterEntry.createManyAndReturn({
        data: entries.map((e) => ({
          rosterId: roster.id,
          employeeId: e.employeeId,
          date: e.date,
          status: e.status,
          reason: e.reason,
          locked: e.locked,
        })),
        select: { id: true, employeeId: true, date: true },
      });
      const idByKey: Record<string, string> = {};
      for (const row of created) idByKey[`${row.employeeId}|${row.date}`] = row.id;

      const tasks: { entryId: string; brandProcessId: string; isBackupCover: boolean }[] = [];
      for (const e of entries) {
        for (const t of e.tasks) {
          tasks.push({
            entryId: idByKey[`${e.employeeId}|${e.date}`],
            brandProcessId: t.brandProcessId,
            isBackupCover: t.isBackupCover,
          });
        }
      }
      if (tasks.length > 0) await tx.rosterTask.createMany({ data: tasks });
    },
    { timeout: 20000 },
  );
}
