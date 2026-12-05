"use client";
// Side panel for whatever the manager clicked in the grid:
//   EntryPanel    - one employee-day: the reason ("why", USP 1) and a manual edit form (E7)
//   CoveragePanel - one brand-process on one day: who covers it, gaps, one-click fixes
//   DayPanel      - one whole day: who works, who is off, and whether every brand is covered (E6)
import { useState } from "react";
import { Button } from "../ui";
import { ConflictItem } from "./ConflictPanel";
import { STATUS_STYLE, prettyDate } from "@/lib/labels";
import { entryKey, type RosterLookups, type Selection } from "@/lib/roster-view";
import type { DayStatus, Suggestion } from "@/lib/engine/types";

export type EditRequest = { employeeId: string; date: string; status: DayStatus; tasks: string[] };

type Props = {
  selection: Selection;
  lookups: RosterLookups;
  explainMonth: string | null;
  busy: boolean;
  onApply: (s: Suggestion) => void;
  onEdit: (edit: EditRequest) => void;
  onSelect: (s: Selection) => void;
  onClose: () => void;
};

export function CellPanel(props: Props) {
  const selection = props.selection;
  if (selection === null) return null;

  let title = "";
  let body = null;
  if (selection.kind === "entry") {
    const employee = props.lookups.employeeById[selection.employeeId];
    title = `${employee ? employee.name : "?"} · ${prettyDate(selection.date)}`;
    // "key" makes React start a fresh form whenever a different cell is clicked.
    body = <EntryPanel key={entryKey(selection.employeeId, selection.date)} {...props} employeeId={selection.employeeId} date={selection.date} />;
  } else if (selection.kind === "coverage") {
    title = `${props.lookups.labels.bpLabel[selection.brandProcessId]} · ${prettyDate(selection.date)}`;
    body = <CoveragePanel {...props} brandProcessId={selection.brandProcessId} date={selection.date} />;
  } else {
    title = `Day view · ${prettyDate(selection.date)}`;
    body = <DayPanel {...props} date={selection.date} />;
  }

  return (
    <div className="rounded-lg border border-indigo-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-indigo-100 bg-indigo-50 px-3 py-2">
        <h2 className="font-semibold text-indigo-900">{title}</h2>
        <button onClick={props.onClose} className="text-xl leading-none text-indigo-400 hover:text-indigo-800">
          ×
        </button>
      </div>
      <div className="max-h-[60vh] space-y-3 overflow-y-auto p-3 text-sm">{body}</div>
    </div>
  );
}

// ---------- One employee-day ----------

function EntryPanel(props: Props & { employeeId: string; date: string }) {
  const { lookups, employeeId, date } = props;
  const entry = lookups.entryByKey[entryKey(employeeId, date)];
  const [status, setStatus] = useState<DayStatus>(entry ? entry.status : "WORK");
  const [tasks, setTasks] = useState<string[]>(entry ? entry.tasks.map((t) => t.brandProcessId) : []);
  const [extraBp, setExtraBp] = useState("");

  if (!entry) return <p className="text-gray-500">No roster entry for this day.</p>;

  const employee = lookups.employeeById[employeeId];
  const duties = lookups.dutiesByEmployee[employeeId] ?? [];
  const dutyIds = duties.map((d) => d.brandProcessId);
  const problems = lookups.employeeConflicts[entryKey(employeeId, date)] ?? [];
  const holiday = lookups.holidayByDate[date];
  const statuses: DayStatus[] = ["WORK", "WEEKLY_OFF", "LEAVE", "HOLIDAY", "COMP_OFF"];
  // Tasks picked that are not one of their assignments (the validator will flag NOT_TRAINED).
  const extraTaskIds = tasks.filter((id) => !dutyIds.includes(id));
  const otherBpIds = Object.keys(lookups.coverageByBp).filter((id) => !dutyIds.includes(id) && !tasks.includes(id));
  otherBpIds.sort((a, b) => lookups.labels.bpLabel[a].localeCompare(lookups.labels.bpLabel[b]));

  function toggleTask(bpId: string) {
    if (tasks.includes(bpId)) setTasks(tasks.filter((id) => id !== bpId));
    else setTasks([...tasks, bpId]);
  }

  function neededToday(bpId: string): number {
    const row = lookups.coverageByBp[bpId];
    return row && row.days[date] ? row.days[date].needed : 0;
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <span className={`${STATUS_STYLE[entry.status].className} rounded px-2 py-0.5 text-xs font-semibold`}>
          {STATUS_STYLE[entry.status].label}
        </span>
        {entry.locked && <span className="rounded bg-gray-100 px-2 py-0.5 text-xs">✎ manual edit (locked)</span>}
        {holiday && <span className="rounded bg-purple-100 px-2 py-0.5 text-xs text-purple-800">{holiday}</span>}
        <span className="text-xs text-gray-500">
          {employee.code} · {lookups.labels.podName[employee.podId]} · max {employee.maxDailyLoad}/day
        </span>
      </div>

      <div className="rounded-md bg-amber-50 p-2.5">
        <div className="mb-0.5 text-xs font-semibold tracking-wide text-amber-800 uppercase">Why</div>
        <p className="text-gray-800">{entry.reason}</p>
      </div>

      {entry.status === "WORK" && (
        <div>
          <div className="mb-1 text-xs font-semibold text-gray-500 uppercase">Covering</div>
          {entry.tasks.length === 0 && <p className="text-gray-500">Nothing needs them today (available as a backup).</p>}
          <ul className="space-y-0.5">
            {entry.tasks.map((t) => (
              <li key={t.brandProcessId}>
                {lookups.labels.bpLabel[t.brandProcessId]}
                {t.isBackupCover && <span className="ml-1 text-xs font-semibold text-orange-700">(backup cover)</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {problems.length > 0 && (
        <ul className="space-y-2">
          {problems.map((c) => (
            <ConflictItem key={c.id} conflict={c} explainMonth={props.explainMonth} busy={props.busy} onApply={props.onApply} />
          ))}
        </ul>
      )}

      <div className="border-t pt-3">
        <div className="mb-2 text-xs font-semibold text-gray-500 uppercase">Manual edit</div>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as DayStatus)}
          className="mb-2 w-full rounded-md border border-gray-300 px-2 py-1.5"
        >
          {statuses.map((s) => (
            <option key={s} value={s}>
              {STATUS_STYLE[s].label}
            </option>
          ))}
        </select>

        {status === "WORK" && (
          <div className="mb-2 space-y-1">
            {duties.map((d) => {
              const needed = neededToday(d.brandProcessId);
              return (
                <label key={d.brandProcessId} className="flex items-center gap-2">
                  <input type="checkbox" checked={tasks.includes(d.brandProcessId)} onChange={() => toggleTask(d.brandProcessId)} />
                  <span>{lookups.labels.bpLabel[d.brandProcessId]}</span>
                  <span className="text-xs text-gray-500">
                    {d.role === "PRIMARY" ? "primary" : "backup"} · {needed > 0 ? `needs ${needed}` : "closed today"}
                  </span>
                </label>
              );
            })}
            {extraTaskIds.map((id) => (
              <label key={id} className="flex items-center gap-2 text-red-700">
                <input type="checkbox" checked onChange={() => toggleTask(id)} />
                <span>{lookups.labels.bpLabel[id]}</span>
                <span className="text-xs">not trained</span>
              </label>
            ))}
            <div className="flex gap-1 pt-1">
              <select value={extraBp} onChange={(e) => setExtraBp(e.target.value)} className="flex-1 rounded-md border border-gray-300 px-2 py-1 text-xs">
                <option value="">Add another brand-process...</option>
                {otherBpIds.map((id) => (
                  <option key={id} value={id}>
                    {lookups.labels.bpLabel[id]}
                  </option>
                ))}
              </select>
              <Button
                small
                variant="secondary"
                disabled={extraBp === ""}
                onClick={() => {
                  setTasks([...tasks, extraBp]);
                  setExtraBp("");
                }}
              >
                Add
              </Button>
            </div>
          </div>
        )}

        <Button busy={props.busy} busyLabel="Saving and re-validating…" onClick={() => props.onEdit({ employeeId, date, status, tasks })}>
          Save and re-validate
        </Button>
        <p className="mt-1 text-xs text-gray-500">
          The day is locked so repairs keep it. Other people are not moved; the validator shows any new conflicts.
        </p>
      </div>
    </>
  );
}

// ---------- One brand-process on one day ----------

function CoveragePanel(props: Props & { brandProcessId: string; date: string }) {
  const { lookups, brandProcessId, date } = props;
  const row = lookups.coverageByBp[brandProcessId];
  const cell = row ? row.days[date] : undefined;
  const problems = lookups.coverageConflicts[entryKey(brandProcessId, date)] ?? [];
  const primaries = lookups.primaryIdsByBp[brandProcessId] ?? [];
  const backups = lookups.backupIdsByBp[brandProcessId] ?? [];

  if (!cell) return <p className="text-gray-500">No data.</p>;

  function personLine(id: string) {
    const entry = lookups.entryByKey[entryKey(id, date)];
    const status = entry ? STATUS_STYLE[entry.status].label : "-";
    const covers = entry !== undefined && entry.tasks.some((t) => t.brandProcessId === brandProcessId);
    return (
      <li key={id} className="flex items-center justify-between">
        <button
          className="text-left text-indigo-700 hover:underline"
          onClick={() => props.onSelect({ kind: "entry", employeeId: id, date })}
        >
          {lookups.labels.employeeName[id]}
        </button>
        <span className={`text-xs ${covers ? "font-semibold text-emerald-700" : "text-gray-500"}`}>
          {covers ? "covering" : status.toLowerCase()}
        </span>
      </li>
    );
  }

  return (
    <>
      <p>
        {cell.needed === 0 ? (
          <span className="text-gray-500">Closed this day (operating calendar or public holiday).</span>
        ) : (
          <span className={cell.covered >= cell.needed ? "text-emerald-700" : "font-semibold text-red-700"}>
            {cell.covered} of {cell.needed} required covered
          </span>
        )}
      </p>
      <div>
        <div className="mb-1 text-xs font-semibold text-gray-500 uppercase">Primary</div>
        <ul className="space-y-0.5">{primaries.length > 0 ? primaries.map(personLine) : <li className="text-gray-500">(none)</li>}</ul>
      </div>
      <div>
        <div className="mb-1 text-xs font-semibold text-gray-500 uppercase">Trained backups</div>
        <ul className="space-y-0.5">{backups.length > 0 ? backups.map(personLine) : <li className="text-gray-500">(none)</li>}</ul>
      </div>
      {problems.length > 0 && (
        <ul className="space-y-2">
          {problems.map((c) => (
            <ConflictItem key={c.id} conflict={c} explainMonth={props.explainMonth} busy={props.busy} onApply={props.onApply} />
          ))}
        </ul>
      )}
    </>
  );
}

// ---------- One whole day ----------

function DayPanel(props: Props & { date: string }) {
  const { lookups, date } = props;
  const working: string[] = [];
  const away: { id: string; status: DayStatus }[] = [];
  for (const id of Object.keys(lookups.employeeById)) {
    const entry = lookups.entryByKey[entryKey(id, date)];
    if (!entry) continue;
    if (entry.status === "WORK") working.push(id);
    else away.push({ id, status: entry.status });
  }
  working.sort((a, b) => lookups.labels.employeeCode[a].localeCompare(lookups.labels.employeeCode[b]));

  const openBps = Object.keys(lookups.coverageByBp).filter((id) => lookups.coverageByBp[id].days[date].needed > 0);
  const shortBps = openBps.filter((id) => {
    const cell = lookups.coverageByBp[id].days[date];
    return cell.covered < cell.needed;
  });
  const holiday = lookups.holidayByDate[date];

  return (
    <>
      {holiday && <p className="rounded bg-purple-100 px-2 py-1 text-purple-800">Public holiday: {holiday}</p>}
      <p>
        <strong>{working.length}</strong> working · <strong>{away.length}</strong> off ·{" "}
        <strong>{openBps.length}</strong> brand-processes open ·{" "}
        <strong className={shortBps.length > 0 ? "text-red-700" : "text-emerald-700"}>{shortBps.length} short</strong>
      </p>
      {shortBps.length > 0 && (
        <div>
          <div className="mb-1 text-xs font-semibold text-red-700 uppercase">Not fully covered</div>
          <ul className="space-y-0.5">
            {shortBps.map((id) => (
              <li key={id}>
                <button
                  className="text-red-700 hover:underline"
                  onClick={() => props.onSelect({ kind: "coverage", brandProcessId: id, date })}
                >
                  {lookups.labels.bpLabel[id]} ({lookups.coverageByBp[id].days[date].covered}/
                  {lookups.coverageByBp[id].days[date].needed})
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div>
        <div className="mb-1 text-xs font-semibold text-gray-500 uppercase">Working</div>
        <ul className="space-y-0.5">
          {working.map((id) => {
            const entry = lookups.entryByKey[entryKey(id, date)];
            return (
              <li key={id}>
                <button
                  className="text-indigo-700 hover:underline"
                  onClick={() => props.onSelect({ kind: "entry", employeeId: id, date })}
                >
                  {lookups.labels.employeeName[id]}
                </button>
                <span className="text-xs text-gray-500">
                  {" "}
                  {entry.tasks.map((t) => lookups.labels.bpLabel[t.brandProcessId] + (t.isBackupCover ? " (backup)" : "")).join(", ") ||
                    "(spare)"}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
      <div>
        <div className="mb-1 text-xs font-semibold text-gray-500 uppercase">Off</div>
        <ul className="space-y-0.5">
          {away.map((a) => (
            <li key={a.id}>
              <button
                className="text-indigo-700 hover:underline"
                onClick={() => props.onSelect({ kind: "entry", employeeId: a.id, date })}
              >
                {lookups.labels.employeeName[a.id]}
              </button>
              <span className="text-xs text-gray-500"> {STATUS_STYLE[a.status].label.toLowerCase()}</span>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
