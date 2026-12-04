// POST /api/roster/edit  body { month, employeeId, date, status, tasks? }
// A manager's manual change to one employee-day. The engine locks it and re-validates everything.
import type { NextRequest } from "next/server";
import { UserError, checkDate, checkMonth, errorResponse, ok, readBody } from "@/lib/api";
import { loadEngineInput, loadRosterEntries } from "@/lib/load";
import { editEntry, type DayStatus, type RosterTask } from "@/lib/engine";
import { saveAndRepairNextMonth, summarizeConflicts } from "@/lib/roster-service";

const STATUSES: DayStatus[] = ["WORK", "WEEKLY_OFF", "LEAVE", "HOLIDAY", "COMP_OFF"];

export async function POST(request: NextRequest) {
  try {
    const body = await readBody(request);
    const month = checkMonth(body.month);
    const date = checkDate(body.date);
    if (!date.startsWith(month)) throw new UserError("The date is not in this month.");

    const status = STATUSES.find((s) => s === body.status);
    if (!status) throw new UserError("Unknown day status.");

    const input = await loadEngineInput(month);
    const employeeId = String(body.employeeId ?? "");
    if (!input.employees.some((e) => e.id === employeeId)) throw new UserError("Unknown employee.", 404);

    // Tasks: a list of brand-process ids. Whether it is a backup cover depends on the assignment role.
    let tasks: RosterTask[] | undefined = undefined;
    if (status === "WORK" && Array.isArray(body.tasks)) {
      tasks = [];
      for (const raw of body.tasks) {
        const brandProcessId = String(raw);
        if (!input.brandProcesses.some((bp) => bp.id === brandProcessId)) {
          throw new UserError("Unknown brand-process in tasks.");
        }
        const isPrimary = input.assignments.some(
          (a) => a.employeeId === employeeId && a.brandProcessId === brandProcessId && a.role === "PRIMARY",
        );
        tasks.push({ brandProcessId, isBackupCover: !isPrimary });
      }
    }

    const entries = await loadRosterEntries(month);
    if (!entries) throw new UserError("Generate this month's roster first.");

    const result = editEntry(input, entries, { employeeId, date, status, tasks });
    const repairs = await saveAndRepairNextMonth(month, result.entries); // next month looks back at this one
    return ok({ ...summarizeConflicts(result.conflicts), repairs });
  } catch (err) {
    return errorResponse(err);
  }
}
