// Lookups and grouping for the roster screens (client-safe: no database).
// The grid needs quick answers like "what is A05 doing on 13 Jan?" or "which conflicts touch
// Glowify CS on that day?". We build those indexes once per render here.
import { monthDates } from "./engine/dates";
import type { CoverageRow } from "./engine/coverage";
import type { BrandProcess, Conflict, ConflictType, Employee, EngineInput, RosterEntry } from "./engine/types";
import { makeLabels, type Labels } from "./labels";

export type GroupBy = "company" | "pod" | "brand" | "process" | "employee";

/** What the manager clicked: an employee-day, a coverage cell, or a whole day. */
export type Selection =
  | { kind: "entry"; employeeId: string; date: string }
  | { kind: "coverage"; brandProcessId: string; date: string }
  | { kind: "day"; date: string }
  | null;

export type Duty = { brandProcessId: string; role: "PRIMARY" | "BACKUP" };

export type RosterLookups = {
  labels: Labels;
  dates: string[];
  entryByKey: Record<string, RosterEntry>; // "employeeId|date"
  employeeConflicts: Record<string, Conflict[]>; // "employeeId|date", employee-specific problems only
  coverageConflicts: Record<string, Conflict[]>; // "brandProcessId|date"
  coverageByBp: Record<string, CoverageRow>;
  holidayByDate: Record<string, string>;
  employeeById: Record<string, Employee>;
  bpById: Record<string, BrandProcess>;
  dutiesByEmployee: Record<string, Duty[]>;
  primaryIdsByBp: Record<string, string[]>;
  backupIdsByBp: Record<string, string[]>;
};

// Conflicts that are about one person's day (shown as a red dot on that employee's cell).
const EMPLOYEE_CONFLICT_TYPES: ConflictType[] = [
  "OVERLOAD",
  "WORKING_ON_LEAVE",
  "NOT_TRAINED",
  "PENDING_LEAVE",
  "TOO_MANY_DAYS_IN_A_ROW",
];

export function entryKey(id: string, date: string): string {
  return `${id}|${date}`;
}

export function buildLookups(
  input: EngineInput,
  entries: RosterEntry[],
  conflicts: Conflict[],
  coverageRows: CoverageRow[],
): RosterLookups {
  const lookups: RosterLookups = {
    labels: makeLabels(input),
    dates: monthDates(input.month),
    entryByKey: {},
    employeeConflicts: {},
    coverageConflicts: {},
    coverageByBp: {},
    holidayByDate: {},
    employeeById: {},
    bpById: {},
    dutiesByEmployee: {},
    primaryIdsByBp: {},
    backupIdsByBp: {},
  };

  for (const entry of entries) lookups.entryByKey[entryKey(entry.employeeId, entry.date)] = entry;
  for (const row of coverageRows) lookups.coverageByBp[row.brandProcessId] = row;
  for (const h of input.holidays) lookups.holidayByDate[h.date] = h.name;
  for (const e of input.employees) lookups.employeeById[e.id] = e;
  for (const bp of input.brandProcesses) lookups.bpById[bp.id] = bp;

  for (const a of input.assignments) {
    if (!lookups.dutiesByEmployee[a.employeeId]) lookups.dutiesByEmployee[a.employeeId] = [];
    lookups.dutiesByEmployee[a.employeeId].push({ brandProcessId: a.brandProcessId, role: a.role });
    const target = a.role === "PRIMARY" ? lookups.primaryIdsByBp : lookups.backupIdsByBp;
    if (!target[a.brandProcessId]) target[a.brandProcessId] = [];
    target[a.brandProcessId].push(a.employeeId);
  }

  for (const c of conflicts) {
    if (!c.date) continue;
    if (c.brandProcessId && (c.type === "COVERAGE_GAP" || c.type === "UNDERSTAFFED")) {
      const key = entryKey(c.brandProcessId, c.date);
      if (!lookups.coverageConflicts[key]) lookups.coverageConflicts[key] = [];
      lookups.coverageConflicts[key].push(c);
    }
    if (EMPLOYEE_CONFLICT_TYPES.includes(c.type)) {
      for (const id of c.employeeIds) {
        const key = entryKey(id, c.date);
        if (!lookups.employeeConflicts[key]) lookups.employeeConflicts[key] = [];
        lookups.employeeConflicts[key].push(c);
      }
    }
  }
  return lookups;
}

/** One block of the grid: employee rows, then a coverage row per brand-process. */
export type GridSection = {
  title: string;
  subtitle: string;
  employeeIds: string[];
  brandProcessIds: string[];
  /** brand/process views: only these tasks are highlighted in employee cells */
  focusBpIds: string[] | null;
};

/** Active employees, pod lead first, then by code. */
function sortEmployees(employees: Employee[]): Employee[] {
  return [...employees].sort((a, b) => {
    if (a.isPodLead !== b.isPodLead) return a.isPodLead ? -1 : 1;
    return a.code.localeCompare(b.code);
  });
}

function sortBps(input: EngineInput, lookups: RosterLookups, bps: BrandProcess[]): BrandProcess[] {
  // Only brand-processes of active brands have a coverage row.
  const withRows = bps.filter((bp) => lookups.coverageByBp[bp.id] !== undefined);
  return withRows.sort((a, b) => lookups.labels.bpLabel[a.id].localeCompare(lookups.labels.bpLabel[b.id]));
}

/** Everyone assigned to one of these brand-processes (primary or backup). */
function employeesOn(input: EngineInput, bpIds: string[]): Employee[] {
  const ids = new Set<string>();
  for (const a of input.assignments) {
    if (bpIds.includes(a.brandProcessId)) ids.add(a.employeeId);
  }
  return input.employees.filter((e) => e.active && ids.has(e.id));
}

/** Build the grid sections for the chosen Group-by view. */
export function buildSections(
  input: EngineInput,
  lookups: RosterLookups,
  groupBy: GroupBy,
  key: string,
): GridSection[] {
  const active = input.employees.filter((e) => e.active);

  if (groupBy === "company" || groupBy === "pod") {
    const pods = groupBy === "pod" ? input.pods.filter((p) => p.id === key) : input.pods;
    const sections: GridSection[] = [];
    for (const pod of pods) {
      const people = sortEmployees(active.filter((e) => e.podId === pod.id));
      const brandIds = input.brands.filter((b) => b.podId === pod.id).map((b) => b.id);
      const bps = sortBps(input, lookups, input.brandProcesses.filter((bp) => brandIds.includes(bp.brandId)));
      const lead = people.find((e) => e.isPodLead);
      sections.push({
        title: pod.name,
        subtitle: `${people.length} employees · ${brandIds.length} brands${lead ? ` · lead ${lead.name}` : ""}`,
        employeeIds: people.map((e) => e.id),
        brandProcessIds: bps.map((bp) => bp.id),
        focusBpIds: null,
      });
    }
    return sections;
  }

  if (groupBy === "brand") {
    const brands = input.brands.filter((b) => b.id === key);
    return brands.map((brand) => {
      const bps = sortBps(input, lookups, input.brandProcesses.filter((bp) => bp.brandId === brand.id));
      const bpIds = bps.map((bp) => bp.id);
      const people = sortEmployees(employeesOn(input, bpIds));
      return {
        title: brand.name,
        subtitle: `${lookups.labels.podName[brand.podId] ?? ""} · ${bps.length} process(es) · ${people.length} people trained`,
        employeeIds: people.map((e) => e.id),
        brandProcessIds: bpIds,
        focusBpIds: bpIds,
      };
    });
  }

  if (groupBy === "process") {
    const processes = input.processes.filter((p) => p.id === key);
    return processes.map((process) => {
      const bps = sortBps(input, lookups, input.brandProcesses.filter((bp) => bp.processId === process.id));
      const bpIds = bps.map((bp) => bp.id);
      const people = sortEmployees(employeesOn(input, bpIds));
      return {
        title: `${process.code} · ${process.name}`,
        subtitle: `${bps.length} brand(s) run this process · ${people.length} people trained`,
        employeeIds: people.map((e) => e.id),
        brandProcessIds: bpIds,
        focusBpIds: bpIds,
      };
    });
  }

  return []; // the employee view uses its own calendar component
}

/** The first choice in the second dropdown for a Group-by view. */
export function defaultKey(input: EngineInput, groupBy: GroupBy): string {
  if (groupBy === "pod") return input.pods[0] ? input.pods[0].id : "";
  if (groupBy === "brand") {
    const brand = input.brands.find((b) => b.active);
    return brand ? brand.id : "";
  }
  if (groupBy === "process") return input.processes[0] ? input.processes[0].id : "";
  if (groupBy === "employee") {
    const employee = input.employees.find((e) => e.active);
    return employee ? employee.id : "";
  }
  return "";
}
