// POST /api/roster/generate  body { month }  -> build the month from scratch and save it.
import type { NextRequest } from "next/server";
import { checkMonth, errorResponse, ok, readBody } from "@/lib/api";
import { loadEngineInput, saveRoster } from "@/lib/load";
import { generateRoster } from "@/lib/engine";
import { summarizeConflicts } from "@/lib/roster-service";

export async function POST(request: NextRequest) {
  try {
    const body = await readBody(request);
    const month = checkMonth(body.month);

    const input = await loadEngineInput(month);
    const result = generateRoster(input); // steps 1-5, including validation
    await saveRoster(month, result.entries);

    return ok({ month, entries: result.entries.length, ...summarizeConflicts(result.conflicts) });
  } catch (err) {
    return errorResponse(err);
  }
}
