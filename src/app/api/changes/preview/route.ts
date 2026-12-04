// POST /api/changes/preview  body { month, leave: {employeeId, startDate, endDate, type, status, note} }
// What-if (USP 2): shows what a new leave would do to the roster. NOTHING is saved.
import type { NextRequest } from "next/server";
import { UserError, checkMonth, errorResponse, ok, readBody } from "@/lib/api";
import { loadEngineInput, loadRosterEntries } from "@/lib/load";
import { previewChange, type EngineInput } from "@/lib/engine";
import { readLeave } from "@/lib/setup-server";
import type { FormValues } from "@/lib/setup-config";

export async function POST(request: NextRequest) {
  try {
    const body = await readBody(request);
    const month = checkMonth(body.month);
    const leave = readLeave((body.leave ?? {}) as FormValues);

    const oldInput = await loadEngineInput(month);
    if (!oldInput.employees.some((e) => e.id === leave.employeeId)) throw new UserError("Unknown employee.", 404);
    const entries = await loadRosterEntries(month);
    if (!entries) throw new UserError("Generate this month's roster first.");

    // The "new" world = the old one plus this leave (with a temporary id).
    const newInput: EngineInput = {
      ...oldInput,
      leaves: [...oldInput.leaves, { id: "what-if", ...leave }],
    };
    const preview = previewChange(oldInput, newInput, entries);

    // Send only what the page needs (not the full repaired roster).
    return ok({
      newConflicts: preview.newConflicts,
      resolvedConflicts: preview.resolvedConflicts,
      changedEntries: preview.changedEntries,
      hardBefore: preview.before.filter((c) => c.severity === "HARD").length,
      hardAfter: preview.after.filter((c) => c.severity === "HARD").length,
    });
  } catch (err) {
    return errorResponse(err);
  }
}
