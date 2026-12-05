// PUT /api/settings  body { maxConsecutiveWorkDays }  -> save the roster rules, then repair saved rosters.
import type { NextRequest } from "next/server";
import { UserError, errorResponse, ok, readBody } from "@/lib/api";
import { prisma } from "@/lib/db";
import { applyWithRepair } from "@/lib/roster-service";

// With one weekly off per week, fewer than 6 can never be met; 13 or more never binds.
const MIN_LIMIT = 6;
const MAX_LIMIT = 13;

export async function PUT(request: NextRequest) {
  try {
    const body = await readBody(request);
    const limit = Number(body.maxConsecutiveWorkDays);
    if (!Number.isInteger(limit) || limit < MIN_LIMIT || limit > MAX_LIMIT) {
      throw new UserError(`Max working days in a row must be a whole number from ${MIN_LIMIT} to ${MAX_LIMIT}.`);
    }
    // A rule change can affect every saved month, so all of them are repaired.
    const repairs = await applyWithRepair(async () => {
      await prisma.rosterSettings.upsert({
        where: { id: "default" },
        create: { id: "default", maxConsecutiveWorkDays: limit },
        update: { maxConsecutiveWorkDays: limit },
      });
    });
    return ok({ repairs });
  } catch (err) {
    return errorResponse(err);
  }
}
