// Turns a roster into CSV text for download (USP 5). Two layouts:
//   grid     - employees x days, like the screen, plus covered/needed rows per brand-process
//   detailed - one row per employee-day, including the reason (good for filtering in Excel)
import { monthDates, weekdayOf } from "./engine/dates";
import type { CoverageSummary } from "./engine/coverage";
import type { EngineInput, RosterEntry } from "./engine/types";
import { STATUS_STYLE, WEEKDAY_NAMES, makeLabels } from "./labels";

/** Quote a value if it contains a comma, quote or line break (standard CSV rule). */
function cell(value: string | number | boolean): string {
  const text = String(value);
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function line(values: (string | number | boolean)[]): string {
  return values.map(cell).join(",");
}

function entryIndex(entries: RosterEntry[]): Record<string, RosterEntry> {
  const index: Record<string, RosterEntry> = {};
  for (const e of entries) index[`${e.employeeId}|${e.date}`] = e;
  return index;
}

export function rosterGridCsv(input: EngineInput, entries: RosterEntry[], coverage: CoverageSummary): string {
  const labels = makeLabels(input);
  const dates = monthDates(input.month);
  const index = entryIndex(entries);
  const rows: string[] = [];

  rows.push(line(["Code", "Name", "Pod", ...dates.map((d) => `${d.slice(8)} ${WEEKDAY_NAMES[weekdayOf(d)]}`)]));
  for (const employee of input.employees) {
    if (!employee.active) continue;
    const cells: string[] = [];
    for (const date of dates) {
      const entry = index[`${employee.id}|${date}`];
      if (!entry) cells.push("");
      else if (entry.status !== "WORK") cells.push(STATUS_STYLE[entry.status].short);
      else if (entry.tasks.length === 0) cells.push("spare");
      else {
        const tasks = entry.tasks.map((t) => labels.bpLabel[t.brandProcessId] + (t.isBackupCover ? " (backup)" : ""));
        cells.push(tasks.join("; "));
      }
    }
    rows.push(line([employee.code, employee.name, labels.podName[employee.podId] ?? "", ...cells]));
  }

  rows.push("");
  rows.push(line(["Coverage (covered/needed)", "", "", ...dates.map(() => "")]));
  for (const row of coverage.rows) {
    const cells = dates.map((d) => {
      const c = row.days[d];
      return c.needed === 0 ? "closed" : `${c.covered}/${c.needed}`;
    });
    rows.push(line([labels.bpLabel[row.brandProcessId], "", "", ...cells]));
  }
  rows.push("");
  rows.push(line(["Legend: OFF weekly off, LV leave, HOL public holiday, CO comp-off, spare = working, available as backup"]));
  return rows.join("\r\n");
}

export function rosterDetailedCsv(input: EngineInput, entries: RosterEntry[]): string {
  const labels = makeLabels(input);
  const rows: string[] = [];
  rows.push(line(["Date", "Weekday", "Code", "Name", "Pod", "Status", "Covers", "Backup cover", "Manual edit", "Reason"]));
  const sorted = [...entries].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return (labels.employeeCode[a.employeeId] ?? "").localeCompare(labels.employeeCode[b.employeeId] ?? "");
  });
  for (const e of sorted) {
    const employee = input.employees.find((x) => x.id === e.employeeId);
    rows.push(
      line([
        e.date,
        WEEKDAY_NAMES[weekdayOf(e.date)],
        labels.employeeCode[e.employeeId] ?? "",
        labels.employeeName[e.employeeId] ?? "",
        employee ? labels.podName[employee.podId] ?? "" : "",
        STATUS_STYLE[e.status].label,
        e.tasks.map((t) => labels.bpLabel[t.brandProcessId]).join("; "),
        e.tasks.some((t) => t.isBackupCover) ? "yes" : "no",
        e.locked ? "yes" : "no",
        e.reason,
      ]),
    );
  }
  return rows.join("\r\n");
}
