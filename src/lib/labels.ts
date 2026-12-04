// Display helpers shared by pages and client components (no database access here).
// They turn ids from the engine input into readable names.
import type { DayStatus, EngineInput } from "./engine/types";

export const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export type Labels = {
  employeeName: Record<string, string>;
  employeeCode: Record<string, string>;
  brandName: Record<string, string>;
  processCode: Record<string, string>;
  podName: Record<string, string>;
  /** brandProcessId -> "Glowify · CS" */
  bpLabel: Record<string, string>;
};

export function makeLabels(input: EngineInput): Labels {
  const labels: Labels = {
    employeeName: {},
    employeeCode: {},
    brandName: {},
    processCode: {},
    podName: {},
    bpLabel: {},
  };
  for (const e of input.employees) {
    labels.employeeName[e.id] = e.name;
    labels.employeeCode[e.id] = e.code;
  }
  for (const b of input.brands) labels.brandName[b.id] = b.name;
  for (const p of input.processes) labels.processCode[p.id] = p.code;
  for (const p of input.pods) labels.podName[p.id] = p.name;
  for (const bp of input.brandProcesses) {
    const brand = labels.brandName[bp.brandId] ?? "?";
    const process = labels.processCode[bp.processId] ?? "?";
    labels.bpLabel[bp.id] = `${brand} · ${process}`;
  }
  return labels;
}

/** Short cell text and Tailwind colours for each day status. */
export const STATUS_STYLE: Record<DayStatus, { short: string; label: string; className: string }> = {
  WORK: { short: "", label: "Working", className: "bg-white text-gray-800" },
  WEEKLY_OFF: { short: "OFF", label: "Weekly off", className: "bg-sky-100 text-sky-800" },
  LEAVE: { short: "LV", label: "Leave", className: "bg-amber-200 text-amber-900" },
  HOLIDAY: { short: "HOL", label: "Public holiday", className: "bg-purple-100 text-purple-800" },
  COMP_OFF: { short: "CO", label: "Comp-off", className: "bg-emerald-100 text-emerald-800" },
};

/** "2027-01-26" -> "Tue 26 Jan" (computed in UTC so there are no timezone surprises). */
export function prettyDate(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  const month = d.toLocaleString("en-GB", { month: "short", timeZone: "UTC" });
  return `${WEEKDAY_NAMES[d.getUTCDay()]} ${d.getUTCDate()} ${month}`;
}

/** "2027-01" -> "January 2027" */
export function prettyMonth(month: string): string {
  const d = new Date(`${month}-01T00:00:00Z`);
  return d.toLocaleString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
}

/** The calendar preset a brand-process matches, in the brief's words. */
export function calendarPresetName(weekdays: number[], openOnHolidays: boolean): string {
  const sorted = [...weekdays].sort().join(",");
  if (sorted === "0,1,2,3,4,5,6" && openOnHolidays) return "365-day";
  if (sorted === "0,1,2,3,4,5,6" && !openOnHolidays) return "Every day except holidays";
  if (sorted === "1,2,3,4,5,6" && !openOnHolidays) return "Sundays & holidays off";
  const days = [...weekdays].sort().map((d) => WEEKDAY_NAMES[d]).join(" ");
  return `Custom: ${days}${openOnHolidays ? ", open on holidays" : ", holidays off"}`;
}
