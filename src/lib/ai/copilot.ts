// AI copilot (USP 4). The AI answers roster questions by calling READ-ONLY tools that run our engine.
// It can never save anything: a what-if leave comes back as a "proposal", and the manager clicks
// Apply in the UI, which uses the normal change route (same as the Changes page).
import { getRosterState, type RosterState } from "../roster-service";
import { analyzeRisk, employeeImpact, previewChange, type Conflict, type EngineInput } from "../engine";
import { STATUS_STYLE, WEEKDAY_NAMES, makeLabels, prettyDate, type Labels } from "../labels";
import { weekdayOf } from "../engine/dates";
import { generate, textOf, type FunctionDeclaration, type GeminiContent } from "./gemini";

export type ChatMessage = { role: "user" | "assistant"; text: string };

/** A change the AI suggests; nothing is saved until the manager clicks Apply. */
export type LeaveProposal = {
  employeeId: string;
  employeeName: string;
  startDate: string;
  endDate: string;
  type: "PLANNED" | "SICK" | "COMP_OFF";
  hardBefore: number;
  hardAfter: number;
};

export type CopilotAnswer = { reply: string; toolsUsed: string[]; proposal: LeaveProposal | null };

// ---------- Tool definitions (what the AI is told it can call) ----------

const TOOLS: FunctionDeclaration[] = [
  {
    name: "get_roster_summary",
    description: "Coverage % for the month, conflict counts, and the list of HARD conflicts.",
  },
  {
    name: "get_conflicts",
    description: "List conflicts, optionally filtered by severity, date or brand name.",
    parameters: {
      type: "object",
      properties: {
        severity: { type: "string", description: "HARD, SOFT or INFO", enum: ["HARD", "SOFT", "INFO"] },
        date: { type: "string", description: "A date like 2027-01-10" },
        brand: { type: "string", description: "Brand name, e.g. Glowify" },
      },
    },
  },
  {
    name: "who_works_on",
    description: "Who works on a date (with what they cover), who is off and why, and which brand-processes are short.",
    parameters: {
      type: "object",
      properties: { date: { type: "string", description: "A date like 2027-01-26" } },
      required: ["date"],
    },
  },
  {
    name: "get_employee_month",
    description: "One employee's month: each day's status, what they cover, and the reason for every non-working day.",
    parameters: {
      type: "object",
      properties: { employee: { type: "string", description: "Employee code (e.g. A05) or name" } },
      required: ["employee"],
    },
  },
  {
    name: "get_brand_coverage",
    description: "For one brand: its processes, who is primary/backup, and the days it is short.",
    parameters: {
      type: "object",
      properties: { brand: { type: "string", description: "Brand name, e.g. Glowify" } },
      required: ["brand"],
    },
  },
  {
    name: "preview_leave",
    description:
      "WHAT-IF: what would happen if an employee took leave on these dates. Saves nothing. Returns new and resolved " +
      "conflicts and the re-planned days. The manager can then apply it with a button.",
    parameters: {
      type: "object",
      properties: {
        employee: { type: "string", description: "Employee code (e.g. A05) or name" },
        startDate: { type: "string", description: "First day, like 2027-01-13" },
        endDate: { type: "string", description: "Last day (inclusive), like 2027-01-13" },
        type: { type: "string", description: "PLANNED, SICK or COMP_OFF", enum: ["PLANNED", "SICK", "COMP_OFF"] },
      },
      required: ["employee", "startDate", "endDate"],
    },
  },
  {
    name: "get_risk",
    description: "Single points of failure: brand-processes with too few trained people, and who would leave gaps if away.",
  },
];

function systemPrompt(month: string): string {
  return [
    "You are the roster copilot for an operations manager of a customer-support team.",
    `The month being viewed is ${month}. Dates are YYYY-MM-DD. Weeks run Monday to Sunday.`,
    "Always use the tools to get facts; never invent names, dates or numbers.",
    "Dates in tool results include their weekday, e.g. '2027-01-10 (Sun)'. Use those weekdays; never work out a weekday yourself.",
    "Rules of this roster: client coverage, approved leave, the daily load limit and one weekly off per week are",
    "HARD rules. Preferred days off and fair Sunday offs are SOFT. HARD always wins.",
    "You cannot change data. For 'what if X is absent' questions call preview_leave; tell the manager they can",
    "press the Apply button to save it. Keep answers short and practical: lead with the answer, then bullets.",
  ].join(" ");
}

// ---------- Tool implementations (plain functions over the engine) ----------

type Context = { state: RosterState; labels: Labels; proposal: LeaveProposal | null };

/** "2027-01-10" -> "2027-01-10 (Sun)", so the AI never has to calculate weekdays. */
function day(date: string): string {
  return `${date} (${WEEKDAY_NAMES[weekdayOf(date)]})`;
}

function findEmployee(input: EngineInput, query: string): { id: string; name: string } | null {
  const q = query.trim().toLowerCase();
  const active = input.employees.filter((e) => e.active);
  const byCode = active.find((e) => e.code.toLowerCase() === q);
  if (byCode) return { id: byCode.id, name: byCode.name };
  const byName = active.filter((e) => e.name.toLowerCase().includes(q));
  if (byName.length === 1) return { id: byName[0].id, name: byName[0].name };
  return null;
}

function findBrandId(input: EngineInput, query: string): string | null {
  const q = query.trim().toLowerCase();
  const brand = input.brands.find((b) => b.name.toLowerCase() === q) ?? input.brands.find((b) => b.name.toLowerCase().includes(q));
  return brand ? brand.id : null;
}

function conflictLine(c: Conflict): string {
  const fixes = c.suggestions.map((s) => s.text).join(" | ");
  return `[${c.severity}] ${c.message}${fixes ? ` Fixes: ${fixes}` : ""}`;
}

function runTool(name: string, args: Record<string, unknown>, ctx: Context): Record<string, unknown> {
  const { state, labels } = ctx;
  const input = state.input;
  const entries = state.entries;
  if (!entries || !state.coverage) return { error: "No roster has been generated for this month yet." };

  if (name === "get_roster_summary") {
    const hard = state.conflicts.filter((c) => c.severity === "HARD");
    const pct = state.coverage.requiredSlots > 0 ? (100 * state.coverage.filledSlots) / state.coverage.requiredSlots : 100;
    return {
      coveragePercent: Math.round(pct * 10) / 10,
      requiredSlots: state.coverage.requiredSlots,
      filledSlots: state.coverage.filledSlots,
      hard: hard.length,
      soft: state.conflicts.filter((c) => c.severity === "SOFT").length,
      info: state.conflicts.filter((c) => c.severity === "INFO").length,
      hardConflicts: hard.slice(0, 25).map(conflictLine),
    };
  }

  if (name === "get_conflicts") {
    let list = state.conflicts;
    if (typeof args.severity === "string") list = list.filter((c) => c.severity === args.severity);
    if (typeof args.date === "string") list = list.filter((c) => c.date === args.date);
    if (typeof args.brand === "string") {
      const brand = args.brand.toLowerCase();
      list = list.filter((c) => c.message.toLowerCase().includes(brand));
    }
    return { count: list.length, conflicts: list.slice(0, 30).map(conflictLine) };
  }

  if (name === "who_works_on") {
    const date = String(args.date ?? "");
    const working: string[] = [];
    const off: string[] = [];
    for (const e of entries) {
      if (e.date !== date) continue;
      const who = `${labels.employeeName[e.employeeId]} (${labels.employeeCode[e.employeeId]})`;
      if (e.status === "WORK") {
        const tasks = e.tasks.map((t) => labels.bpLabel[t.brandProcessId] + (t.isBackupCover ? " as backup" : ""));
        working.push(`${who}: ${tasks.join(", ") || "spare"}`);
      } else {
        off.push(`${who}: ${STATUS_STYLE[e.status].label} - ${e.reason}`);
      }
    }
    if (working.length === 0 && off.length === 0) return { error: `No roster entries on ${date}.` };
    const short: string[] = [];
    for (const row of state.coverage.rows) {
      const cell = row.days[date];
      if (cell && cell.needed > 0 && cell.covered < cell.needed) {
        short.push(`${labels.bpLabel[row.brandProcessId]} ${cell.covered}/${cell.needed}`);
      }
    }
    const holiday = input.holidays.find((h) => h.date === date);
    return { date: prettyDate(date), holiday: holiday ? holiday.name : null, working, off, shortBrandProcesses: short };
  }

  if (name === "get_employee_month") {
    const employee = findEmployee(input, String(args.employee ?? ""));
    if (!employee) return { error: `No single employee matches "${args.employee}". Use a code like A05.` };
    const days = entries
      .filter((e) => e.employeeId === employee.id)
      .map((e) => {
        const tasks = e.tasks.map((t) => labels.bpLabel[t.brandProcessId] + (t.isBackupCover ? " (backup)" : ""));
        const what = e.status === "WORK" ? `work: ${tasks.join(", ") || "spare"}` : STATUS_STYLE[e.status].label;
        return e.status === "WORK" ? `${day(e.date)} ${what}` : `${day(e.date)} ${what} - ${e.reason}`;
      });
    return { employee: employee.name, days };
  }

  if (name === "get_brand_coverage") {
    const brandId = findBrandId(input, String(args.brand ?? ""));
    if (!brandId) return { error: `No brand matches "${args.brand}".` };
    const processes = input.brandProcesses
      .filter((bp) => bp.brandId === brandId)
      .map((bp) => {
        const primaries = input.assignments.filter((a) => a.brandProcessId === bp.id && a.role === "PRIMARY");
        const backups = input.assignments.filter((a) => a.brandProcessId === bp.id && a.role === "BACKUP");
        const row = state.coverage ? state.coverage.rows.find((r) => r.brandProcessId === bp.id) : undefined;
        const shortDays: string[] = [];
        if (row) {
          for (const [date, cell] of Object.entries(row.days)) {
            if (cell.needed > 0 && cell.covered < cell.needed) shortDays.push(`${day(date)} ${cell.covered}/${cell.needed}`);
          }
        }
        return {
          process: labels.bpLabel[bp.id],
          operatingDays: bp.operatingWeekdays.map((d) => WEEKDAY_NAMES[d]).join(" "),
          openOnHolidays: bp.openOnHolidays,
          minStaff: bp.minStaff,
          primary: primaries.map((a) => labels.employeeName[a.employeeId]),
          backups: backups.map((a) => labels.employeeName[a.employeeId]),
          shortDays,
        };
      });
    return { brand: labels.brandName[brandId], processes };
  }

  if (name === "preview_leave") {
    const employee = findEmployee(input, String(args.employee ?? ""));
    if (!employee) return { error: `No single employee matches "${args.employee}". Use a code like A05.` };
    const startDate = String(args.startDate ?? "");
    const endDate = String(args.endDate ?? startDate);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate) || endDate < startDate) {
      return { error: "Dates must look like 2027-01-13 and the end must not be before the start." };
    }
    const type = args.type === "PLANNED" || args.type === "COMP_OFF" ? args.type : "SICK";
    const newInput: EngineInput = {
      ...input,
      leaves: [...input.leaves, { id: "ai-what-if", employeeId: employee.id, startDate, endDate, type, status: "APPROVED" }],
    };
    const preview = previewChange(input, newInput, entries);
    const hardBefore = preview.before.filter((c) => c.severity === "HARD").length;
    const hardAfter = preview.after.filter((c) => c.severity === "HARD").length;
    ctx.proposal = { employeeId: employee.id, employeeName: employee.name, startDate, endDate, type, hardBefore, hardAfter };
    return {
      employee: employee.name,
      hardConflictsBefore: hardBefore,
      hardConflictsAfter: hardAfter,
      newConflicts: preview.newConflicts.map(conflictLine),
      resolvedConflicts: preview.resolvedConflicts.map((c) => c.message),
      replannedDays: preview.changedEntries.map(
        (c) => `${labels.employeeName[c.after.employeeId]} ${day(c.after.date)}: ${c.before.status} -> ${c.after.status}. ${c.after.reason}`,
      ),
      note: "Nothing was saved. The manager can press Apply to save this leave.",
    };
  }

  if (name === "get_risk") {
    const risks = analyzeRisk(input).filter((r) => r.level !== "LOW");
    const people = employeeImpact(input);
    return {
      brandProcesses: risks.map((r) => {
        const train = r.crossTrainIds.map((id) => labels.employeeName[id]).join(", ");
        return `[${r.level}] ${labels.bpLabel[r.brandProcessId]}: ${r.reason}${train ? ` Suggested to cross-train: ${train}.` : ""}`;
      }),
      peopleRisk: people.map((p) => p.reason),
    };
  }

  return { error: `Unknown tool ${name}.` };
}

// ---------- The conversation loop ----------

/**
 * Send the conversation to Gemini. While the model asks for tools, run them and send the results
 * back (at most 6 rounds). Return the final text, the tools used and any what-if proposal.
 */
export async function askCopilot(month: string, messages: ChatMessage[]): Promise<CopilotAnswer> {
  const state = await getRosterState(month);
  const ctx: Context = { state, labels: makeLabels(state.input), proposal: null };

  const contents: GeminiContent[] = messages.slice(-12).map((m) => ({
    role: m.role === "user" ? "user" : "model",
    parts: [{ text: m.text }],
  }));
  const toolsUsed: string[] = [];

  for (let round = 0; round < 6; round++) {
    const reply = await generate(systemPrompt(month), contents, TOOLS);
    const calls = reply.parts.filter((p) => p.functionCall);
    if (calls.length === 0) {
      return { reply: textOf(reply) || "(no answer)", toolsUsed, proposal: ctx.proposal };
    }
    contents.push(reply); // keep the model's turn exactly as sent (includes any thought signatures)
    const results: GeminiContent = { role: "user", parts: [] };
    for (const part of calls) {
      const call = part.functionCall!;
      toolsUsed.push(call.name);
      const result = runTool(call.name, call.args ?? {}, ctx);
      results.parts.push({ functionResponse: { name: call.name, response: result } });
    }
    contents.push(results);
  }
  return { reply: "I needed too many steps for that. Please ask a narrower question.", toolsUsed, proposal: ctx.proposal };
}

/** "Explain this conflict" (one call, no tools): plain-English cause and the trade-offs of each fix. */
export async function explainConflict(month: string, conflictId: string): Promise<string> {
  const state = await getRosterState(month);
  const conflict = state.conflicts.find((c) => c.id === conflictId);
  if (!conflict) return "This conflict no longer exists (the roster changed). Refresh the page.";
  const labels = makeLabels(state.input);
  const ctx: Context = { state, labels, proposal: null };

  // Give the model the facts around the conflict, gathered by our own tools.
  const facts: Record<string, unknown> = { conflict: conflictLine(conflict) };
  if (conflict.date) facts.thatDay = runTool("who_works_on", { date: conflict.date }, ctx);
  if (conflict.brandProcessId) {
    const bp = state.input.brandProcesses.find((b) => b.id === conflict.brandProcessId);
    if (bp) facts.brand = runTool("get_brand_coverage", { brand: labels.brandName[bp.brandId] }, ctx);
  }

  const prompt =
    "Explain this roster conflict to the operations manager in under 120 words: why it happened, " +
    "then each possible fix with its trade-off, then your recommendation. Use only these facts:\n" +
    JSON.stringify(facts);
  const reply = await generate(systemPrompt(month), [{ role: "user", parts: [{ text: prompt }] }]);
  return textOf(reply) || "(no explanation)";
}
