// POST /api/ai/explain  body { month, conflictId } -> { text }: AI explanation of one conflict.
import type { NextRequest } from "next/server";
import { UserError, checkMonth, errorResponse, fail, ok, readBody } from "@/lib/api";
import { explainConflict } from "@/lib/ai/copilot";
import { AiNotConfiguredError } from "@/lib/ai/gemini";

export async function POST(request: NextRequest) {
  try {
    const body = await readBody(request);
    const month = checkMonth(body.month);
    if (typeof body.conflictId !== "string") throw new UserError("Missing conflictId.");
    return ok({ text: await explainConflict(month, body.conflictId) });
  } catch (err) {
    if (err instanceof AiNotConfiguredError) return fail(err.message, 503);
    return errorResponse(err);
  }
}
