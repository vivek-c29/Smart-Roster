"use client";
// The interactive roster screen: Group-by toolbar, grid (or employee calendar), side panel and
// live conflict panel. Edits and one-click fixes go to the API; then router.refresh() re-runs the
// server page, which re-validates the roster, so the conflicts shown are always current.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { RosterGrid } from "./RosterGrid";
import { EmployeeCalendar } from "./EmployeeCalendar";
import { CellPanel, type EditRequest } from "./CellPanel";
import { ConflictPanel } from "./ConflictPanel";
import { STATUS_STYLE } from "@/lib/labels";
import { callApi } from "@/lib/client-api";
import { buildLookups, buildSections, defaultKey, type GroupBy, type Selection } from "@/lib/roster-view";
import type { CoverageSummary } from "@/lib/engine/coverage";
import type { Conflict, EngineInput, RosterEntry, Suggestion } from "@/lib/engine/types";

type Props = {
  month: string;
  input: EngineInput;
  entries: RosterEntry[];
  conflicts: Conflict[];
  coverage: CoverageSummary;
  initialGroupBy: GroupBy;
  initialKey: string;
  aiEnabled: boolean;
};

type Counts = { hard: number; soft: number; info: number };

const GROUP_LABELS: Record<GroupBy, string> = {
  company: "Company",
  pod: "Pod",
  brand: "Brand",
  process: "Process",
  employee: "Employee",
};

export function RosterView(props: Props) {
  const router = useRouter();
  const { input } = props;
  const [groupBy, setGroupBy] = useState<GroupBy>(props.initialGroupBy);
  const [key, setKey] = useState<string>(props.initialKey);
  const [selection, setSelection] = useState<Selection>(null);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<{ text: string; isError: boolean } | null>(null);

  const lookups = buildLookups(input, props.entries, props.conflicts, props.coverage.rows);

  // Choices for the second dropdown, depending on the Group-by view.
  let choices: { value: string; label: string }[] = [];
  if (groupBy === "pod") choices = input.pods.map((p) => ({ value: p.id, label: p.name }));
  if (groupBy === "brand") {
    choices = input.brands.filter((b) => b.active).map((b) => ({ value: b.id, label: b.name }));
  }
  if (groupBy === "process") choices = input.processes.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}` }));
  if (groupBy === "employee") {
    choices = input.employees.filter((e) => e.active).map((e) => ({ value: e.id, label: `${e.code} · ${e.name}` }));
  }

  function changeGroupBy(next: GroupBy) {
    setGroupBy(next);
    setKey(defaultKey(input, next));
  }

  const sections = buildSections(input, lookups, groupBy, key);

  // ---------- Actions ----------

  async function runAction(work: () => Promise<Counts | { repairs: unknown[] }>, successText: string) {
    setBusy(true);
    setFlash(null);
    try {
      const result = await work();
      let text = successText;
      if ("hard" in result) text += ` Re-validated: ${result.hard} HARD, ${result.soft} SOFT conflict(s).`;
      setFlash({ text, isError: false });
      router.refresh();
    } catch (err) {
      setFlash({ text: err instanceof Error ? err.message : "Something went wrong.", isError: true });
    } finally {
      setBusy(false);
    }
  }

  function handleApply(suggestion: Suggestion) {
    const text =
      suggestion.kind === "TRAIN_BACKUP"
        ? "Backup assignment added and the roster repaired."
        : "Fix applied.";
    runAction(() => callApi("/api/roster/apply-suggestion", "POST", { month: props.month, suggestion }), text);
  }

  function handleEdit(edit: EditRequest) {
    runAction(() => callApi<Counts>("/api/roster/edit", "POST", { month: props.month, ...edit }), "Edit saved.");
  }

  function focusConflict(c: Conflict) {
    if (!c.date) return;
    if (c.brandProcessId && (c.type === "COVERAGE_GAP" || c.type === "UNDERSTAFFED")) {
      setSelection({ kind: "coverage", brandProcessId: c.brandProcessId, date: c.date });
    } else if (c.employeeIds.length > 0) {
      setSelection({ kind: "entry", employeeId: c.employeeIds[0], date: c.date });
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm">
          <span className="font-medium text-gray-700">Group by</span>
          <select
            value={groupBy}
            onChange={(e) => changeGroupBy(e.target.value as GroupBy)}
            className="rounded-md border border-gray-300 px-2 py-1"
          >
            {(Object.keys(GROUP_LABELS) as GroupBy[]).map((g) => (
              <option key={g} value={g}>
                {GROUP_LABELS[g]}
              </option>
            ))}
          </select>
        </label>
        {groupBy !== "company" && (
          <select value={key} onChange={(e) => setKey(e.target.value)} className="rounded-md border border-gray-300 px-2 py-1 text-sm">
            {choices.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-2 text-xs">
          {(Object.keys(STATUS_STYLE) as (keyof typeof STATUS_STYLE)[]).map((s) => (
            <span key={s} className={`${STATUS_STYLE[s].className} rounded border border-gray-200 px-1.5 py-0.5`}>
              {STATUS_STYLE[s].short || "CS"} {STATUS_STYLE[s].label.toLowerCase()}
            </span>
          ))}
          <span className="rounded border border-gray-200 px-1.5 py-0.5">CS+1 = two processes</span>
          <span className="rounded border border-gray-200 px-1.5 py-0.5">— spare (available as backup)</span>
          <span className="rounded border border-gray-200 px-1.5 py-0.5 font-bold text-orange-700">bold = backup cover</span>
          <span className="rounded border border-gray-200 px-1.5 py-0.5">✎ manual</span>
          <span className="rounded border border-gray-200 px-1.5 py-0.5">
            <span className="text-red-600">●</span> conflict
          </span>
        </div>
      </div>

      {flash && (
        <p className={`rounded-md px-3 py-2 text-sm ${flash.isError ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-800"}`}>
          {flash.text}
        </p>
      )}

      <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
        <div className="min-w-0 flex-1 space-y-4">
          {groupBy === "employee" ? (
            <EmployeeCalendar employeeId={key} lookups={lookups} selection={selection} onSelect={setSelection} />
          ) : sections.length === 0 ? (
            <p className="text-sm text-gray-500">Nothing to show for this choice.</p>
          ) : (
            sections.map((section) => (
              <RosterGrid key={section.title} section={section} lookups={lookups} selection={selection} onSelect={setSelection} />
            ))
          )}
        </div>
        <aside className="w-full shrink-0 space-y-3 xl:sticky xl:top-4 xl:w-[380px]">
          <CellPanel
            selection={selection}
            lookups={lookups}
            explainMonth={props.aiEnabled ? props.month : null}
            busy={busy}
            onApply={handleApply}
            onEdit={handleEdit}
            onSelect={setSelection}
            onClose={() => setSelection(null)}
          />
          <ConflictPanel conflicts={props.conflicts} explainMonth={props.aiEnabled ? props.month : null} busy={busy} onApply={handleApply} onFocus={focusConflict} />
        </aside>
      </div>
    </div>
  );
}

