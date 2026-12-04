// POST /api/roster/apply-suggestion  body { month, suggestion }  -> one-click fix (USP 2).
//   ASSIGN_BACKUP / MOVE_WEEKLY_OFF change the roster (engine: applySuggestion).
//   TRAIN_BACKUP changes master data (adds a BACKUP assignment), then saved rosters are repaired.
import type { NextRequest } from "next/server";
import { UserError, checkMonth, errorResponse, ok, readBody } from "@/lib/api";
import { prisma } from "@/lib/db";
import { loadEngineInput, loadRosterEntries } from "@/lib/load";
import { applySuggestion, type Suggestion } from "@/lib/engine";
import { applyWithRepair, saveAndRepairNextMonth, summarizeConflicts } from "@/lib/roster-service";

export async function POST(request: NextRequest) {
  try {
    const body = await readBody(request);
    const month = checkMonth(body.month);
    const suggestion = body.suggestion as Suggestion | undefined;
    if (!suggestion || typeof suggestion !== "object") throw new UserError("Missing suggestion.");

    if (suggestion.kind === "TRAIN_BACKUP") {
      const employeeId = suggestion.employeeId;
      const brandProcessId = suggestion.brandProcessId;
      if (!employeeId || !brandProcessId) throw new UserError("This suggestion has no employee or process.");
      const repairs = await applyWithRepair(async () => {
        await prisma.assignment.upsert({
          where: { employeeId_brandProcessId: { employeeId, brandProcessId } },
          create: { employeeId, brandProcessId, role: "BACKUP" },
          update: {}, // already assigned: nothing to change
        });
      });
      return ok({ repairs });
    }

    if (suggestion.kind !== "ASSIGN_BACKUP" && suggestion.kind !== "MOVE_WEEKLY_OFF") {
      throw new UserError("This suggestion needs a manager's decision; it can't be applied automatically.");
    }

    const input = await loadEngineInput(month);
    const entries = await loadRosterEntries(month);
    if (!entries) throw new UserError("Generate this month's roster first.");

    const result = applySuggestion(input, entries, suggestion);
    const repairs = await saveAndRepairNextMonth(month, result.entries); // next month looks back at this one
    return ok({ ...summarizeConflicts(result.conflicts), repairs });
  } catch (err) {
    return errorResponse(err);
  }
}
