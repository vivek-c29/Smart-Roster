// POST /api/ai/chat  body { month, messages: [{ role: "user"|"assistant", text }] }
// -> { reply, toolsUsed, proposal }. The AI only reads data; it never saves anything.
import type { NextRequest } from "next/server";
import { UserError, checkMonth, errorResponse, fail, ok, readBody } from "@/lib/api";
import { askCopilot, type ChatMessage } from "@/lib/ai/copilot";
import { AiNotConfiguredError } from "@/lib/ai/gemini";

export async function POST(request: NextRequest) {
  try {
    const body = await readBody(request);
    const month = checkMonth(body.month);
    if (!Array.isArray(body.messages) || body.messages.length === 0) throw new UserError("Ask a question first.");

    const messages: ChatMessage[] = [];
    for (const raw of body.messages) {
      const m = raw as { role?: unknown; text?: unknown };
      if ((m.role === "user" || m.role === "assistant") && typeof m.text === "string" && m.text.trim() !== "") {
        messages.push({ role: m.role, text: m.text.slice(0, 2000) });
      }
    }
    if (messages.length === 0 || messages[messages.length - 1].role !== "user") {
      throw new UserError("The last message must be a question.");
    }
    return ok(await askCopilot(month, messages));
  } catch (err) {
    if (err instanceof AiNotConfiguredError) return fail(err.message, 503);
    return errorResponse(err);
  }
}
