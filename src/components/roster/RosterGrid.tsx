// The roster table for one section: employees (rows) x days (columns), then one coverage row
// per brand-process. Click any cell to see WHY (the reason) and to edit it.
import { weekdayOf } from "@/lib/engine/dates";
import { STATUS_STYLE, WEEKDAY_NAMES } from "@/lib/labels";
import { entryKey, type GridSection, type RosterLookups, type Selection } from "@/lib/roster-view";
import type { RosterEntry } from "@/lib/engine/types";

type Props = {
  section: GridSection;
  lookups: RosterLookups;
  selection: Selection;
  onSelect: (selection: Selection) => void;
};

/** Text inside a WORK cell: the process codes (or brand names in focus views). */
function workCellText(entry: RosterEntry, lookups: RosterLookups, focusBpIds: string[] | null): string {
  let tasks = entry.tasks;
  if (focusBpIds) tasks = tasks.filter((t) => focusBpIds.includes(t.brandProcessId));
  if (tasks.length === 0) return focusBpIds ? "·" : "—"; // "·" = working elsewhere, "—" = spare (backup)
  const bp = lookups.bpById[tasks[0].brandProcessId];
  const code = bp ? lookups.labels.processCode[bp.processId] ?? "?" : "?";
  if (tasks.length > 1) return `${code}+${tasks.length - 1}`; // e.g. "CS+1" = CS and one more
  return code;
}

export function RosterGrid(props: Props) {
  const { section, lookups, selection } = props;
  const { labels, dates } = lookups;

  /** Light shading for weekend and holiday columns, so the month's shape is easy to see. */
  function columnShade(date: string): string {
    if (lookups.holidayByDate[date]) return "bg-holiday-soft";
    const weekday = weekdayOf(date);
    if (weekday === 0 || weekday === 6) return "bg-gray-100";
    return "";
  }

  function isSelectedEntry(employeeId: string, date: string): boolean {
    return selection !== null && selection.kind === "entry" && selection.employeeId === employeeId && selection.date === date;
  }
  function isSelectedCoverage(bpId: string, date: string): boolean {
    return (
      selection !== null && selection.kind === "coverage" && selection.brandProcessId === bpId && selection.date === date
    );
  }

  return (
    // max-h + overflow-auto makes this box scroll on its own, so the header row (sticky top-0)
    // and the name column (sticky left-0) stay visible while you scroll the grid.
    <div className="max-h-[75vh] overflow-auto rounded-lg border border-gray-200 bg-white shadow-sm">
      <table className="border-separate border-spacing-0 text-xs">
        <thead className="sticky top-0 z-20">
          <tr>
            <th className="sticky left-0 z-30 min-w-[190px] border-r border-b border-gray-200 bg-gray-50 px-2 py-1 text-left">
              <div className="text-sm font-semibold">{section.title}</div>
              <div className="font-normal text-gray-500">{section.subtitle}</div>
            </th>
            {dates.map((date) => {
              const weekday = weekdayOf(date);
              const holiday = lookups.holidayByDate[date];
              const tint = columnShade(date) || "bg-gray-50";
              const selected = selection !== null && selection.kind === "day" && selection.date === date;
              return (
                <th
                  key={date}
                  onClick={() => props.onSelect({ kind: "day", date })}
                  title={holiday ? `${holiday} (click for the day view)` : "Click for the day view"}
                  className={`${tint} ${selected ? "ring-2 ring-indigo-500 ring-inset" : ""} w-9 min-w-9 cursor-pointer border-b border-gray-200 px-0.5 py-1 text-center font-medium hover:bg-indigo-50`}
                >
                  <div className="text-[10px] text-gray-500">{WEEKDAY_NAMES[weekday].slice(0, 2)}</div>
                  <div>{Number(date.slice(8))}</div>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {section.employeeIds.map((employeeId) => {
            const employee = lookups.employeeById[employeeId];
            return (
              <tr key={employeeId}>
                <td className="sticky left-0 z-10 border-r border-b border-gray-200 bg-white px-2 py-1 whitespace-nowrap">
                  <span className="font-mono text-gray-500">{employee.code}</span>{" "}
                  <span className="font-medium">{employee.name}</span>
                  {employee.isPodLead && <span className="ml-1 text-amber-600" title="Pod lead">★</span>}
                </td>
                {dates.map((date) => {
                  const entry = lookups.entryByKey[entryKey(employeeId, date)];
                  if (!entry) return <td key={date} className={`${columnShade(date)} border-b border-gray-100`} />;

                  const style = STATUS_STYLE[entry.status];
                  const problems = lookups.employeeConflicts[entryKey(employeeId, date)] ?? [];
                  const hasHard = problems.some((c) => c.severity === "HARD");
                  const backup = entry.status === "WORK" && entry.tasks.some((t) => t.isBackupCover);
                  const text = entry.status === "WORK" ? workCellText(entry, lookups, section.focusBpIds) : style.short;
                  const dim = entry.status === "WORK" && text === "·";
                  // Working cells are white, so give them the weekend/holiday column shade.
                  const colors = entry.status === "WORK" ? `${columnShade(date) || "bg-white"} text-gray-800` : style.className;

                  return (
                    <td
                      key={date}
                      onClick={() => props.onSelect({ kind: "entry", employeeId, date })}
                      title={entry.reason}
                      className={`${colors} ${dim ? "text-gray-300" : ""} ${
                        backup ? "font-bold text-orange-700" : ""
                      } ${isSelectedEntry(employeeId, date) ? "ring-2 ring-indigo-500 ring-inset" : ""} relative h-7 cursor-pointer border-b border-l border-gray-100 text-center text-[11px] hover:outline hover:outline-indigo-300`}
                    >
                      {text}
                      {entry.locked && <span className="absolute top-0 left-0.5 text-[8px] text-gray-500" title="Manual edit">✎</span>}
                      {problems.length > 0 && (
                        <span
                          className={`absolute top-0.5 right-0.5 h-1.5 w-1.5 rounded-full ${hasHard ? "bg-hard" : "bg-soft"}`}
                        />
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}

          {section.brandProcessIds.length > 0 && (
            <tr>
              <td colSpan={dates.length + 1} className="border-b border-gray-200 bg-gray-50 px-2 py-1 text-[11px] font-semibold tracking-wide text-gray-500 uppercase">
                Coverage (covered / needed)
              </td>
            </tr>
          )}
          {section.brandProcessIds.map((bpId) => {
            const row = lookups.coverageByBp[bpId];
            return (
              <tr key={bpId}>
                <td className="sticky left-0 z-10 border-r border-b border-gray-200 bg-white px-2 py-1 whitespace-nowrap text-gray-700">
                  {labels.bpLabel[bpId]}
                </td>
                {dates.map((date) => {
                  const cell = row ? row.days[date] : undefined;
                  if (!cell) return <td key={date} className="border-b border-gray-100" />;
                  let colors = "bg-gray-50 text-gray-300"; // closed
                  let text = "–";
                  if (cell.needed > 0) {
                    text = `${cell.covered}/${cell.needed}`;
                    if (cell.covered >= cell.needed) colors = "bg-ok-soft text-ok"; // covered
                    else if (cell.covered === 0) colors = "bg-hard text-white font-bold"; // nobody: gap
                    else colors = "bg-hard-soft text-hard font-bold"; // some, but short
                  }
                  return (
                    <td
                      key={date}
                      onClick={() => props.onSelect({ kind: "coverage", brandProcessId: bpId, date })}
                      title={cell.needed === 0 ? "Closed" : `${cell.covered} of ${cell.needed} covered`}
                      className={`${colors} ${isSelectedCoverage(bpId, date) ? "ring-2 ring-indigo-500 ring-inset" : ""} h-6 cursor-pointer border-b border-l border-gray-100 text-center text-[10px]`}
                    >
                      {text}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
