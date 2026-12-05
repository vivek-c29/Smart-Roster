"use client";
// Company-wide roster rules (Setup page). Saving repairs every saved roster, like any setup change.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Card, ErrorText } from "./ui";
import { callApi } from "@/lib/client-api";
import type { RepairReport } from "@/lib/roster-service";

export function RosterRulesForm(props: { maxConsecutiveWorkDays: number }) {
  const router = useRouter();
  const [limit, setLimit] = useState(String(props.maxConsecutiveWorkDays));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const result = await callApi<{ repairs: RepairReport[] }>("/api/settings", "PUT", {
        maxConsecutiveWorkDays: Number(limit),
      });
      const parts = result.repairs.map(
        (r) => `${r.month}: ${r.changedDays} day(s) re-planned, ${r.hardConflicts} HARD conflict(s) remaining`,
      );
      setMessage(parts.length > 0 ? `Saved. Rosters repaired automatically - ${parts.join("; ")}.` : "Saved.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="mb-6">
      <h2 className="font-semibold">Roster rules</h2>
      <p className="mb-3 text-sm text-gray-600">
        HARD rule: nobody works more than this many days in a row (weekly offs, leave and holidays count as rest).
        Recommended 10. A limit of 6 means a weekly off can never move later in the week, which blocks Sunday rotation.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <label className="text-sm font-medium" htmlFor="maxConsecutiveWorkDays">
          Max working days in a row
        </label>
        <input
          id="maxConsecutiveWorkDays"
          type="number"
          min={6}
          max={13}
          value={limit}
          onChange={(e) => setLimit(e.target.value)}
          className="w-20 rounded-md border border-gray-300 px-2 py-1 text-sm"
        />
        <Button onClick={save} disabled={busy}>
          {busy ? "Saving..." : "Save"}
        </Button>
      </div>
      {message && <p className="mt-2 text-sm text-gray-700">{message}</p>}
      <div className="mt-2">
        <ErrorText message={error} />
      </div>
    </Card>
  );
}
