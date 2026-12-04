// GET /api/roster?month=2027-01 -> the saved roster with fresh conflicts and coverage totals.
import type { NextRequest } from "next/server";
import { checkMonth, errorResponse, ok } from "@/lib/api";
import { getRosterState } from "@/lib/roster-service";

export async function GET(request: NextRequest) {
  try {
    const month = checkMonth(request.nextUrl.searchParams.get("month"));
    const state = await getRosterState(month);
    return ok({
      month,
      version: state.version,
      entries: state.entries,
      conflicts: state.conflicts,
      coverage: state.coverage
        ? {
            requiredSlots: state.coverage.requiredSlots,
            filledSlots: state.coverage.filledSlots,
            shortDays: state.coverage.shortDays,
          }
        : null,
    });
  } catch (err) {
    return errorResponse(err);
  }
}
