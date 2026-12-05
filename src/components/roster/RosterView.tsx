"use client";
// The interactive roster screen: Group-by toolbar, grid (or employee calendar), side panel and
// live conflict panel. Edits and one-click fixes go to the API; then router.refresh() re-runs the
// server page, which re-validates the roster, so the conflicts shown are always current.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RosterGrid } from "./RosterGrid";
import { EmployeeCalendar } from "./EmployeeCalendar";
import { CellPanel, type EditRequest } from "./CellPanel";
import { ConflictPanel } from "./ConflictPanel";
import { showToast } from "../Toaster";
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
  const [saving, setSaving] = useState(false);
  // refreshing stays true until the page has re-loaded and re-validated the roster.
  const [refreshing, startRefresh] = useTransition();
  const busy = saving || refreshing;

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
    if (busy) return; // no double submit
    setSaving(true);
    try {
      const result = await work();
      let text = successText;
      if ("hard" in result) text += ` Re-validated: ${result.hard} HARD, ${result.soft} SOFT conflict(s).`;
      showToast(text);
      startRefresh(() => router.refresh());
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Something went wrong.", "error");
    } finally {
      setSaving(false);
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
      </div>

      <Legend />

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
        <aside className="w-full shrink-0 space-y-3 xl:sticky xl:top-20 xl:w-[380px]">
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

/** One small coloured square with a label, for the legend. */
function Swatch(props: { className: string; text?: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`${props.className} inline-flex h-5 min-w-7 items-center justify-center rounded border border-gray-200 px-1 text-[10px]`}>
        {props.text ?? ""}
      </span>
      <span className="text-gray-600">{props.label}</span>
    </span>
  );
}

/** What the colours and symbols in the grid mean. Always visible above the grid. */
function Legend() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs shadow-sm">
      <span className="font-semibold text-gray-700">Legend</span>
      <Swatch className="bg-white text-gray-800" text="CS" label="working (process code)" />
      <Swatch className="bg-white text-gray-800" text="CS+1" label="two processes" />
      <Swatch className="bg-white text-gray-800" text="—" label="spare (backup)" />
      <Swatch className="bg-white font-bold text-orange-700" text="CS" label="backup cover" />
      {(Object.keys(STATUS_STYLE) as (keyof typeof STATUS_STYLE)[])
        .filter((s) => s !== "WORK")
        .map((s) => (
          <Swatch key={s} className={STATUS_STYLE[s].className} text={STATUS_STYLE[s].short} label={STATUS_STYLE[s].label.toLowerCase()} />
        ))}
      <span className="h-4 border-l border-gray-200" />
      <Swatch className="bg-ok-soft text-ok" text="1/1" label="covered" />
      <Swatch className="bg-hard-soft font-bold text-hard" text="1/2" label="short" />
      <Swatch className="bg-hard font-bold text-white" text="0/1" label="gap" />
      <span className="h-4 border-l border-gray-200" />
      <Swatch className="bg-gray-100" label="weekend" />
      <Swatch className="bg-holiday-soft" label="holiday column" />
      <span className="inline-flex items-center gap-1.5 text-gray-600">
        <span className="h-2 w-2 rounded-full bg-hard" /> HARD
        <span className="ml-1 h-2 w-2 rounded-full bg-soft" /> SOFT conflict
      </span>
      <span className="text-gray-600">✎ manual edit</span>
    </div>
  );
}
