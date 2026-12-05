// POST /api/changes/apply  body { month, leave }  -> save the leave and repair saved rosters.
// The repair is the same deterministic one the preview ran, so the result matches the preview.
import type { NextRequest } from "next/server";
import { errorResponse, ok, readBody } from "@/lib/api";
import { prisma } from "@/lib/db";
import { applyWithRepair } from "@/lib/roster-service";
import { monthsAround } from "@/lib/month";
import { readLeave } from "@/lib/setup-server";
import type { FormValues } from "@/lib/setup-config";

export async function POST(request: NextRequest) {
  try {
    const body = await readBody(request);
    const leave = readLeave((body.leave ?? {}) as FormValues);
    // Only the months around the leave can change (plus the month after: it looks back).
    const repairs = await applyWithRepair(async () => {
      await prisma.leave.create({ data: leave });
    }, monthsAround(leave.startDate, leave.endDate));
    return ok({ repairs });
  } catch (err) {
    return errorResponse(err);
  }
}
