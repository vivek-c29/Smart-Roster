// STEP 2 - Fixed unavailability.
// Before planning anything, mark the days an employee is definitely not working:
// approved leave, approved comp-offs, and public holidays they are not needed on.
// Everything else starts as a WORK placeholder for the next steps to refine.
import { approvedLeaveOn, bpLabel, type EngineContext } from "./context";
import { primaryDutiesOn } from "./calendar";
import type { DateStr, RosterEntry } from "./types";

export function initialEntry(ctx: EngineContext, employeeId: string, date: DateStr): RosterEntry {
  const leave = approvedLeaveOn(ctx, employeeId, date);
  if (leave) {
    if (leave.type === "COMP_OFF") {
      return entry(employeeId, date, "COMP_OFF", "Approved comp-off day.");
    }
    const kind = leave.type === "SICK" ? "sick leave" : "planned leave";
    return entry(employeeId, date, "LEAVE", `On approved ${kind}.`);
  }

  const holidayName = ctx.holidayNameByDate[date];
  if (holidayName) {
    // On a holiday the employee only works if one of their own processes stays open.
    const duties = primaryDutiesOn(ctx, employeeId, date);
    if (duties.length === 0) {
      return entry(employeeId, date, "HOLIDAY", `Public holiday (${holidayName}).`);
    }
    const names = duties.map((id) => bpLabel(ctx, id)).join(", ");
    return entry(
      employeeId,
      date,
      "WORK",
      `Works on ${holidayName}: ${names} stays open on public holidays. Earns 1 comp-off.`,
    );
  }

  return entry(employeeId, date, "WORK", "");
}

function entry(
  employeeId: string,
  date: DateStr,
  status: RosterEntry["status"],
  reason: string,
): RosterEntry {
  return { employeeId, date, status, reason, locked: false, tasks: [] };
}
