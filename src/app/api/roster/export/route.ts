// GET /api/roster/export?month=2027-01&format=grid|detailed -> CSV file download (USP 5).
import type { NextRequest } from "next/server";
import { UserError, checkMonth, errorResponse } from "@/lib/api";
import { getRosterState } from "@/lib/roster-service";
import { rosterDetailedCsv, rosterGridCsv } from "@/lib/csv";

export async function GET(request: NextRequest) {
  try {
    const month = checkMonth(request.nextUrl.searchParams.get("month"));
    const format = request.nextUrl.searchParams.get("format") === "detailed" ? "detailed" : "grid";

    const state = await getRosterState(month);
    if (!state.entries || !state.coverage) throw new UserError("Generate this month's roster first.", 404);

    const csv =
      format === "grid"
        ? rosterGridCsv(state.input, state.entries, state.coverage)
        : rosterDetailedCsv(state.input, state.entries);

    // "﻿" (a byte-order mark) makes Excel read the file as UTF-8, so "·" shows correctly.
    return new Response("﻿" + csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="roster-${month}-${format}.csv"`,
      },
    });
  } catch (err) {
    return errorResponse(err);
  }
}
