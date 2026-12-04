"use client";
// Chat with the AI copilot. Answers come from read-only engine tools. A what-if leave comes back
// as a proposal card; only the manager's click on Apply saves it (through /api/changes/apply).
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, ErrorText } from "./ui";
import { SimpleMarkdown } from "./SimpleMarkdown";
import { callApi } from "@/lib/client-api";
import type { ChatMessage, CopilotAnswer, LeaveProposal } from "@/lib/ai/copilot";
import type { RepairReport } from "@/lib/roster-service";

const EXAMPLES = [
  "What are the biggest problems in this month's roster?",
  "What if A05 is sick on 13 Jan?",
  "Who works on Republic Day, and is every brand covered?",
  "Why does Glowify have gaps, and how do I fix them for good?",
];

type Turn = ChatMessage & { toolsUsed?: string[]; proposal?: LeaveProposal | null };

export function Copilot(props: { month: string }) {
  const router = useRouter();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [applied, setApplied] = useState<string | null>(null);

  async function ask(question: string) {
    if (question.trim() === "" || busy) return;
    const next: Turn[] = [...turns, { role: "user", text: question }];
    setTurns(next);
    setDraft("");
    setBusy(true);
    setError(null);
    try {
      const messages: ChatMessage[] = next.map((t) => ({ role: t.role, text: t.text }));
      const answer = await callApi<CopilotAnswer>("/api/ai/chat", "POST", { month: props.month, messages });
      setTurns([...next, { role: "assistant", text: answer.reply, toolsUsed: answer.toolsUsed, proposal: answer.proposal }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The copilot failed.");
    } finally {
      setBusy(false);
    }
  }

  async function apply(p: LeaveProposal) {
    if (!window.confirm(`Save ${p.type.toLowerCase()} leave for ${p.employeeName} (${p.startDate} to ${p.endDate}) and repair the roster?`)) return;
    setBusy(true);
    setError(null);
    try {
      const result = await callApi<{ repairs: RepairReport[] }>("/api/changes/apply", "POST", {
        month: props.month,
        leave: { employeeId: p.employeeId, startDate: p.startDate, endDate: p.endDate, type: p.type, status: "APPROVED", note: "Applied from the AI copilot" },
      });
      const parts = result.repairs.map((r) => `${r.month}: ${r.changedDays} day(s) re-planned, ${r.hardConflicts} HARD left`);
      setApplied(`Saved. ${parts.join("; ")}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Apply failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {turns.length === 0 && (
        <div className="flex flex-wrap gap-2">
          {EXAMPLES.map((q) => (
            <button key={q} onClick={() => ask(q)} className="rounded-full border border-indigo-200 bg-white px-3 py-1 text-sm text-indigo-800 hover:bg-indigo-50">
              {q}
            </button>
          ))}
        </div>
      )}

      <div className="space-y-3">
        {turns.map((t, i) => (
          <div key={i} className={t.role === "user" ? "flex justify-end" : ""}>
            <div className={`max-w-[85%] rounded-lg px-3 py-2 text-sm ${t.role === "user" ? "bg-indigo-600 text-white" : "border border-gray-200 bg-white"}`}>
              {t.role === "user" ? t.text : <SimpleMarkdown text={t.text} />}
              {t.toolsUsed && t.toolsUsed.length > 0 && (
                <div className="mt-1 text-xs text-gray-400">checked: {Array.from(new Set(t.toolsUsed)).join(", ")}</div>
              )}
              {t.proposal && (
                <div className="mt-2 rounded-md border border-indigo-200 bg-indigo-50 p-2 text-gray-800">
                  <div className="font-medium">
                    What-if: {t.proposal.employeeName}, {t.proposal.type.toLowerCase()} leave {t.proposal.startDate}
                    {t.proposal.endDate !== t.proposal.startDate ? ` to ${t.proposal.endDate}` : ""}
                  </div>
                  <div className="text-xs">HARD conflicts {t.proposal.hardBefore} → {t.proposal.hardAfter}. Nothing is saved yet.</div>
                  <div className="mt-1">
                    <Button small disabled={busy} onClick={() => apply(t.proposal!)}>Apply this change</Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        ))}
        {busy && <p className="text-sm text-gray-500">Thinking (checking the roster)...</p>}
      </div>

      <ErrorText message={error} />
      {applied && <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{applied}</p>}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(draft);
        }}
        className="flex gap-2"
      >
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Ask about the roster, e.g. 'What if Ananya is on leave 20-22 Jan?'"
          className="flex-1 rounded-md border border-gray-300 px-3 py-2 text-sm"
        />
        <Button type="submit" disabled={busy || draft.trim() === ""}>Ask</Button>
      </form>
    </div>
  );
}
