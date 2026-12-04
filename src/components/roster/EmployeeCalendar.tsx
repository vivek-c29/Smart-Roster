// Employee-wise view (E5): one person's month as a Monday-to-Sunday calendar, with totals,
// comp-off credits earned, and the reason for every day.
import { mondayOf, addDays } from "@/lib/engine/dates";
import { STATUS_STYLE, WEEKDAY_NAMES } from "@/lib/labels";
import { entryKey, type RosterLookups, type Selection } from "@/lib/roster-view";
import type { DayStatus } from "@/lib/engine/types";

type Props = {
  employeeId: string;
  lookups: RosterLookups;
  selection: Selection;
  onSelect: (s: Selection) => void;
};

export function EmployeeCalendar(props: Props) {
  const { lookups, employeeId } = props;
  const employee = lookups.employeeById[employeeId];
  if (!employee) return <p className="text-gray-500">Pick an employee.</p>;

  const dates = lookups.dates;
  const inMonth = new Set(dates);

  // Totals for the month.
  const totals: Record<DayStatus, number> = { WORK: 0, WEEKLY_OFF: 0, LEAVE: 0, HOLIDAY: 0, COMP_OFF: 0 };
  let backupCovers = 0;
  let holidaysWorked = 0;
  for (const date of dates) {
    const entry = lookups.entryByKey[entryKey(employeeId, date)];
    if (!entry) continue;
    totals[entry.status] += 1;
    if (entry.tasks.some((t) => t.isBackupCover)) backupCovers += 1;
    if (entry.status === "WORK" && lookups.holidayByDate[date]) holidaysWorked += 1;
  }

  // Weeks from the Monday on or before the 1st to the Sunday on or after the last day.
  const weeks: string[][] = [];
  let monday = mondayOf(dates[0]);
  while (monday <= dates[dates.length - 1]) {
    const week: string[] = [];
    for (let i = 0; i < 7; i++) week.push(addDays(monday, i));
    weeks.push(week);
    monday = addDays(monday, 7);
  }

  const duties = lookups.dutiesByEmployee[employeeId] ?? [];
  const preferred = employee.preferredOffDays.map((d) => WEEKDAY_NAMES[d]).join(", ") || "none";

  const stats = [
    { label: "Working days", value: totals.WORK },
    { label: "Weekly offs", value: totals.WEEKLY_OFF },
    { label: "Leave", value: totals.LEAVE },
    { label: "Holidays off", value: totals.HOLIDAY },
    { label: "Comp-offs used", value: totals.COMP_OFF },
    { label: "Comp-offs earned", value: holidaysWorked },
    { label: "Backup covers", value: backupCovers },
  ];

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-gray-200 bg-white p-4">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h2 className="text-lg font-semibold">
            {employee.name} <span className="font-mono text-sm text-gray-500">{employee.code}</span>
            {employee.isPodLead && <span className="ml-2 text-sm text-amber-600">★ pod lead</span>}
          </h2>
          <span className="text-sm text-gray-600">{lookups.labels.podName[employee.podId]}</span>
          <span className="text-sm text-gray-600">Prefers off: {preferred}</span>
          <span className="text-sm text-gray-600">Max {employee.maxDailyLoad} brand-processes/day</span>
        </div>
        <p className="mt-1 text-sm text-gray-600">
          {duties.length === 0
            ? "No assignments."
            : duties.map((d) => `${lookups.labels.bpLabel[d.brandProcessId]} (${d.role.toLowerCase()})`).join(" · ")}
        </p>
        <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-7">
          {stats.map((s) => (
            <div key={s.label} className="rounded-md bg-gray-50 p-2 text-center">
              <div className="text-xl font-semibold">{s.value}</div>
              <div className="text-xs text-gray-500">{s.label}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
          <div key={d} className="text-center text-xs font-semibold text-gray-500">
            {d}
          </div>
        ))}
        {weeks.map((week) =>
          week.map((date) => {
            if (!inMonth.has(date)) return <div key={date} />;
            const entry = lookups.entryByKey[entryKey(employeeId, date)];
            if (!entry) return <div key={date} className="rounded border border-dashed p-2" />;
            const style = STATUS_STYLE[entry.status];
            const selected =
              props.selection !== null &&
              props.selection.kind === "entry" &&
              props.selection.employeeId === employeeId &&
              props.selection.date === date;
            const problems = lookups.employeeConflicts[entryKey(employeeId, date)] ?? [];
            return (
              <button
                key={date}
                onClick={() => props.onSelect({ kind: "entry", employeeId, date })}
                className={`${style.className} ${selected ? "ring-2 ring-indigo-500" : ""} min-h-24 rounded border border-gray-200 p-1.5 text-left text-xs hover:border-indigo-300`}
              >
                <div className="flex justify-between">
                  <span className="font-semibold">{Number(date.slice(8))}</span>
                  <span>
                    {entry.locked && "✎ "}
                    {problems.length > 0 && <span className="text-red-600">●</span>}
                  </span>
                </div>
                <div className="font-medium">{style.label}</div>
                {lookups.holidayByDate[date] && <div className="text-purple-700">{lookups.holidayByDate[date]}</div>}
                {entry.tasks.map((t) => (
                  <div key={t.brandProcessId} className={t.isBackupCover ? "font-semibold text-orange-700" : ""}>
                    {lookups.labels.bpLabel[t.brandProcessId]}
                    {t.isBackupCover ? " (backup)" : ""}
                  </div>
                ))}
              </button>
            );
          }),
        )}
      </div>
      <p className="text-xs text-gray-500">Click a day to read why it was planned that way, or to edit it.</p>
    </div>
  );
}
