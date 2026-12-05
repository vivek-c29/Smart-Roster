"use client";
// Risk report table with pod/level filters and a one-click "Train as backup" button.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Badge, Card, Spinner, StatCard, type Tone } from "./ui";
import { showToast } from "./Toaster";
import { callApi } from "@/lib/client-api";
import type { EmployeeImpact, Pod, RiskItem, RiskLevel } from "@/lib/engine/types";
import type { RepairReport } from "@/lib/roster-service";

type Props = {
  risks: RiskItem[];
  impacts: EmployeeImpact[];
  pods: Pod[];
  podByBp: Record<string, string>;
  podByEmployee: Record<string, string>;
  employeeNames: Record<string, string>;
  bpLabels: Record<string, string>;
};

const LEVEL_TONE: Record<RiskLevel, Tone> = {
  HIGH: "hard",
  MEDIUM: "soft",
  LOW: "ok",
};

export function RiskView(props: Props) {
  const router = useRouter();
  const [podId, setPodId] = useState("");
  const [showLow, setShowLow] = useState(false);
  // The "employeeId|brandProcessId" of the Train button being saved, so only it shows a spinner.
  const [training, setTraining] = useState<string | null>(null);
  const [refreshing, startRefresh] = useTransition();
  const busy = training !== null || refreshing;

  const counts: Record<RiskLevel, number> = { HIGH: 0, MEDIUM: 0, LOW: 0 };
  for (const r of props.risks) counts[r.level] += 1;

  const visibleRisks = props.risks.filter((r) => {
    if (podId !== "" && props.podByBp[r.brandProcessId] !== podId) return false;
    if (!showLow && r.level === "LOW") return false;
    return true;
  });
  const visibleImpacts = props.impacts.filter((i) => podId === "" || props.podByEmployee[i.employeeId] === podId);

  function names(ids: string[]): string {
    if (ids.length === 0) return "(none)";
    return ids.map((id) => props.employeeNames[id]).join(", ");
  }

  async function train(employeeId: string, brandProcessId: string) {
    const who = props.employeeNames[employeeId];
    const what = props.bpLabels[brandProcessId];
    if (busy) return; // no double submit
    if (!window.confirm(`Add ${who} as a BACKUP for ${what}?`)) return;
    setTraining(`${employeeId}|${brandProcessId}`);
    try {
      // Reuses the normal setup API, so saved rosters are repaired automatically.
      const result = await callApi<{ repairs: RepairReport[] }>("/api/setup/assignments", "POST", {
        values: { employeeId, brandProcessId, role: "BACKUP" },
      });
      const parts = result.repairs.map((r) => `${r.month}: ${r.changedDays} day(s) re-planned, ${r.hardConflicts} HARD left`);
      showToast(`${who} is now a backup for ${what}. ${parts.join("; ")}`);
      startRefresh(() => router.refresh());
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not add the backup.", "error");
    } finally {
      setTraining(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3 md:max-w-xl">
        {(["HIGH", "MEDIUM", "LOW"] as RiskLevel[]).map((level) => (
          <StatCard key={level} value={counts[level]} label={`${level} risk`} tone={LEVEL_TONE[level]} />
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-4 text-sm">
        <label className="flex items-center gap-2">
          <span className="font-medium text-gray-700">Pod</span>
          <select value={podId} onChange={(e) => setPodId(e.target.value)} className="rounded-md border border-gray-300 px-2 py-1">
            <option value="">All pods</option>
            {props.pods.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={showLow} onChange={(e) => setShowLow(e.target.checked)} />
          Show LOW risk too
        </label>
      </div>

      <Card>
        <h2 className="mb-2 font-semibold">Brand-processes</h2>
        {visibleRisks.length === 0 ? (
          <p className="text-sm text-ok">Nothing at risk with these filters.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-gray-500 uppercase">
                <tr>
                  <th className="py-1 pr-3">Risk</th>
                  <th className="py-1 pr-3">Brand-process</th>
                  <th className="py-1 pr-3">Primary</th>
                  <th className="py-1 pr-3">Backups</th>
                  <th className="py-1 pr-3">Why</th>
                  <th className="py-1">Cross-train</th>
                </tr>
              </thead>
              <tbody>
                {visibleRisks.map((r) => (
                  <tr key={r.brandProcessId} className="border-t border-gray-100 align-top">
                    <td className="py-2 pr-3">
                      <Badge tone={LEVEL_TONE[r.level]}>{r.level}</Badge>
                    </td>
                    <td className="py-2 pr-3 font-medium whitespace-nowrap">{props.bpLabels[r.brandProcessId]}</td>
                    <td className="py-2 pr-3">{names(r.primaryIds)}</td>
                    <td className="py-2 pr-3">{names(r.backupIds)}</td>
                    <td className="max-w-md py-2 pr-3 text-gray-700">{r.reason}</td>
                    <td className="py-2">
                      {r.crossTrainIds.length === 0 && <span className="text-gray-400">-</span>}
                      <div className="flex flex-col gap-1">
                        {r.crossTrainIds.map((id) => (
                          <button
                            key={id}
                            disabled={busy}
                            onClick={() => train(id, r.brandProcessId)}
                            className="inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-left text-xs whitespace-nowrap text-indigo-800 hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {training === `${id}|${r.brandProcessId}` ? (
                              <>
                                <Spinner className="h-3 w-3" /> Training…
                              </>
                            ) : (
                              <>+ Train {props.employeeNames[id]}</>
                            )}
                          </button>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <h2 className="mb-1 font-semibold">People risk: if this person is away...</h2>
        <p className="mb-2 text-xs text-gray-500">
          People whose absence would leave at least one brand-process short (nobody else trained to fill in).
        </p>
        {visibleImpacts.length === 0 ? (
          <p className="text-sm text-ok">Nobody is a single point of failure with these filters.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-gray-500 uppercase">
              <tr>
                <th className="py-1 pr-3">Employee</th>
                <th className="py-1 pr-3">Left short</th>
                <th className="py-1">What happens</th>
              </tr>
            </thead>
            <tbody>
              {visibleImpacts.map((i) => (
                <tr key={i.employeeId} className="border-t border-gray-100 align-top">
                  <td className="py-2 pr-3 font-medium whitespace-nowrap">{props.employeeNames[i.employeeId]}</td>
                  <td className="py-2 pr-3 whitespace-nowrap">
                    {i.breaksBpIds.length} process(es), {i.brandCount} brand(s)
                  </td>
                  <td className="py-2 text-gray-700">{i.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
