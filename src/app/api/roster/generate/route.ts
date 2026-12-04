// POST /api/roster/generate  body { month }  -> build the month from scratch and save it.
import type { NextRequest } from "next/server";
import { checkMonth, errorResponse, ok, readBody } from "@/lib/api";
import { loadEngineInput } from "@/lib/load";
import { generateRoster } from "@/lib/engine";
import { saveAndRepairNextMonth, summarizeConflicts } from "@/lib/roster-service";

export async function POST(request: NextRequest) {
  try {
    const body = await readBody(request);
    const month = checkMonth(body.month);

    const input = await loadEngineInput(month);
    const result = generateRoster(input); // steps 1-5, including validation
    const repairs = await saveAndRepairNextMonth(month, result.entries); // next month looks back at this one

    return ok({ month, entries: result.entries.length, ...summarizeConflicts(result.conflicts), repairs });
  } catch (err) {
    return errorResponse(err);
  }
}
