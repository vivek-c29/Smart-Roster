"use client";
// Change flow (F1-F3, USP 2): describe a leave -> see what it would do (what-if) -> apply.
// The preview saves nothing. Apply saves the leave and repairs only the affected people and weeks.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button, Card, ErrorText, SeverityBadge } from "./ui";
import { showToast } from "./Toaster";
import { callApi } from "@/lib/client-api";
import { STATUS_STYLE, prettyDate } from "@/lib/labels";
import type { Conflict, RosterEntry } from "@/lib/engine/types";
import type { RepairReport } from "@/lib/roster-service";

type Preview = {
  newConflicts: Conflict[];
  resolvedConflicts: Conflict[];
  changedEntries: { before: RosterEntry; after: RosterEntry }[];
  hardBefore: number;
  hardAfter: number;
};

type Props = {
  month: string;
  employees: { id: string; label: string }[];
  employeeNames: Record<string, string>;
  bpLabels: Record<string, string>;
};

export function ChangeFlow(props: Props) {
  const router = useRouter();
  const [employeeId, setEmployeeId] = useState("");
  const [startDate, setStartDate] = useState(`${props.month}-13`);
  const [endDate, setEndDate] = useState(`${props.month}-13`);
  const [type, setType] = useState("SICK");
  const [preview, setPreview] = useState<Preview | null>(null);
  // Which request is running, so only that button shows a spinner. null = nothing running.
  const [busy, setBusy] = useState<"preview" | "apply" | null>(null);
  const [refreshing, startRefresh] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const leave = { employeeId, startDate, endDate, type, status: "APPROVED", note: "Added from the change flow" };

  async function runPreview() {
    if (busy !== null) return; // no double submit
    setBusy("preview");
    setError(null);
    setDone(null);
    try {
      setPreview(await callApi<Preview>("/api/changes/preview", "POST", { month: props.month, leave }));
    } catch (err) {
      setPreview(null);
      setError(err instanceof Error ? err.message : "Preview failed.");
    } finally {
      setBusy(null);
    }
  }

  async function apply() {
    if (busy !== null) return; // no double submit
    setBusy("apply");
    setError(null);
    try {
      const result = await callApi<{ repairs: RepairReport[] }>("/api/changes/apply", "POST", { month: props.month, leave });
      const parts = result.repairs.map((r) => `${r.month}: ${r.changedDays} day(s) changed, ${r.hardConflicts} HARD left`);
      setDone(`Leave saved and roster repaired. ${parts.join("; ")}`);
      setPreview(null);
      showToast("Leave saved and the roster repaired.");
      startRefresh(() => router.refresh());
    } catch (err) {
      const message = err instanceof Error ? err.message : "Apply failed.";
      setError(message);
      showToast(message, "error");
    } finally {
      setBusy(null);
    }
  }

  function describeDay(e: RosterEntry): string {
    if (e.status !== "WORK") return STATUS_STYLE[e.status].label;
    if (e.tasks.length === 0) return "Working (spare)";
    return "Working: " + e.tasks.map((t) => props.bpLabels[t.brandProcessId] + (t.isBackupCover ? " (backup)" : "")).join(", ");
  }

  const inputClass = "w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm";

  return (
    <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
      <Card className="h-fit space-y-3">
        <h2 className="font-semibold">1. Describe the change</h2>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-gray-700">Employee</span>
          <select value={employeeId} onChange={(e) => { setEmployeeId(e.target.value); setPreview(null); }} className={inputClass}>
            <option value="">Choose...</option>
            {props.employees.map((e) => (
              <option key={e.id} value={e.id}>{e.label}</option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-gray-700">From</span>
            <input type="date" value={startDate} onChange={(e) => { setStartDate(e.target.value); setPreview(null); }} className={inputClass} />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-gray-700">To</span>
            <input type="date" value={endDate} onChange={(e) => { setEndDate(e.target.value); setPreview(null); }} className={inputClass} />
          </label>
        </div>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-gray-700">Type</span>
          <select value={type} onChange={(e) => { setType(e.target.value); setPreview(null); }} className={inputClass}>
            <option value="SICK">Sick</option>
            <option value="PLANNED">Planned</option>
            <option value="COMP_OFF">Comp-off</option>
          </select>
        </label>
        <ErrorText message={error} />
        <Button
          onClick={runPreview}
          disabled={busy !== null || refreshing || employeeId === ""}
          busy={busy === "preview"}
          busyLabel="Checking impact…"
        >
          2. Preview impact (what-if)
        </Button>
        {done && (
          <p className="rounded-md bg-ok-soft px-3 py-2 text-sm text-ok">
            {done}{" "}
            <Link href={`/roster?month=${props.month}&view=employee&key=${employeeId}`} className="underline">
              View in roster
            </Link>
          </p>
        )}
      </Card>

      <div className="space-y-4">
        {preview === null ? (
          <Card>
            <p className="text-sm text-gray-600">
              Pick an employee and dates, then preview. You will see which gaps the leave creates, which colleagues the
              engine would move to cover, and whether any brand is left short. Nothing is saved until you press Apply.
            </p>
          </Card>
        ) : (
          <>
            <Card>
              <div className="flex flex-wrap items-center gap-4">
                <h2 className="font-semibold">Impact of this change</h2>
                <span className="text-sm">
                  HARD conflicts: {preview.hardBefore} →{" "}
                  <strong className={preview.hardAfter > preview.hardBefore ? "text-hard" : "text-ok"}>
                    {preview.hardAfter}
                  </strong>
                </span>
                <span className="text-sm">{preview.changedEntries.length} employee-day(s) re-planned</span>
                <div className="ml-auto flex gap-2">
                  <Button variant="secondary" disabled={busy !== null} onClick={() => setPreview(null)}>Discard</Button>
                  <Button onClick={apply} disabled={busy !== null} busy={busy === "apply"} busyLabel="Applying…">
                    3. Apply change
                  </Button>
                </div>
              </div>
            </Card>

            <Card>
              <h3 className="mb-2 font-semibold">New conflicts ({preview.newConflicts.length})</h3>
              {preview.newConflicts.length === 0 ? (
                <p className="text-sm text-ok">None: the remaining staff and backups still meet every requirement.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {preview.newConflicts.map((c) => (
                    <li key={c.id} className="rounded-md border border-gray-200 p-2">
                      <div className="flex gap-2"><SeverityBadge severity={c.severity} /><span>{c.message}</span></div>
                      {c.suggestions.length > 0 && (
                        <ul className="mt-1 ml-6 list-disc text-xs text-gray-600">
                          {c.suggestions.map((s, i) => <li key={i}>{s.text}</li>)}
                        </ul>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            {preview.resolvedConflicts.length > 0 && (
              <Card>
                <h3 className="mb-2 font-semibold">Resolved by the repair ({preview.resolvedConflicts.length})</h3>
                <ul className="space-y-1 text-sm text-gray-700">
                  {preview.resolvedConflicts.map((c) => (
                    <li key={c.id} className="flex gap-2"><SeverityBadge severity={c.severity} /><span className="line-through">{c.message}</span></li>
                  ))}
                </ul>
              </Card>
            )}

            <Card>
              <h3 className="mb-2 font-semibold">Roster changes ({preview.changedEntries.length})</h3>
              {preview.changedEntries.length === 0 ? (
                <p className="text-sm text-gray-600">No days change.</p>
              ) : (
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-gray-500 uppercase">
                    <tr><th className="py-1">Who</th><th className="py-1">Day</th><th className="py-1">Before</th><th className="py-1">After</th><th className="py-1">Why</th></tr>
                  </thead>
                  <tbody>
                    {preview.changedEntries.map((c) => (
                      <tr key={`${c.after.employeeId}|${c.after.date}`} className="border-t border-gray-100 align-top">
                        <td className="py-1 pr-2 whitespace-nowrap">{props.employeeNames[c.after.employeeId]}</td>
                        <td className="py-1 pr-2 whitespace-nowrap">{prettyDate(c.after.date)}</td>
                        <td className="py-1 pr-2 text-gray-500">{describeDay(c.before)}</td>
                        <td className="py-1 pr-2 font-medium">{describeDay(c.after)}</td>
                        <td className="py-1 text-xs text-gray-600">{c.after.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>
          </>
        )}
      </div>
    </div>
  );
}
