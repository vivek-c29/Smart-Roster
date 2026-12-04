// Lookup tables built once from EngineInput, so the rest of the engine can ask simple
// questions ("who is primary on this brand-process?") without searching arrays every time.
import type {
  Brand,
  BrandProcess,
  DateStr,
  Employee,
  EngineInput,
  Leave,
  Process,
  RosterEntry,
} from "./types";

export type EngineContext = {
  input: EngineInput;
  employees: Employee[]; // active employees only, sorted by code
  employeeById: Record<string, Employee>;
  brandProcessById: Record<string, BrandProcess>;
  brandById: Record<string, Brand>;
  processById: Record<string, Process>;
  holidayNameByDate: Record<DateStr, string>;
  /** brandProcessId -> employee ids */
  primaryIdsByBp: Record<string, string[]>;
  backupIdsByBp: Record<string, string[]>;
  /** employeeId -> brandProcess ids */
  primaryBpIdsByEmployee: Record<string, string[]>;
  backupBpIdsByEmployee: Record<string, string[]>;
  /** brand-processes of active brands only */
  activeBrandProcesses: BrandProcess[];
};

export function buildContext(input: EngineInput): EngineContext {
  const employees = input.employees
    .filter((e) => e.active)
    .sort((a, b) => a.code.localeCompare(b.code));

  const employeeById: Record<string, Employee> = {};
  for (const e of employees) employeeById[e.id] = e;

  const brandById: Record<string, Brand> = {};
  for (const b of input.brands) brandById[b.id] = b;

  const processById: Record<string, Process> = {};
  for (const p of input.processes) processById[p.id] = p;

  const activeBrandProcesses: BrandProcess[] = [];
  const brandProcessById: Record<string, BrandProcess> = {};
  for (const bp of input.brandProcesses) {
    brandProcessById[bp.id] = bp;
    const brand = brandById[bp.brandId];
    if (brand && brand.active) activeBrandProcesses.push(bp);
  }

  const holidayNameByDate: Record<DateStr, string> = {};
  for (const h of input.holidays) holidayNameByDate[h.date] = h.name;

  const primaryIdsByBp: Record<string, string[]> = {};
  const backupIdsByBp: Record<string, string[]> = {};
  const primaryBpIdsByEmployee: Record<string, string[]> = {};
  const backupBpIdsByEmployee: Record<string, string[]> = {};
  for (const bp of activeBrandProcesses) {
    primaryIdsByBp[bp.id] = [];
    backupIdsByBp[bp.id] = [];
  }
  for (const e of employees) {
    primaryBpIdsByEmployee[e.id] = [];
    backupBpIdsByEmployee[e.id] = [];
  }
  for (const a of input.assignments) {
    // Skip assignments to inactive employees or brands.
    if (!employeeById[a.employeeId] || !primaryIdsByBp[a.brandProcessId]) continue;
    if (a.role === "PRIMARY") {
      primaryIdsByBp[a.brandProcessId].push(a.employeeId);
      primaryBpIdsByEmployee[a.employeeId].push(a.brandProcessId);
    } else {
      backupIdsByBp[a.brandProcessId].push(a.employeeId);
      backupBpIdsByEmployee[a.employeeId].push(a.brandProcessId);
    }
  }

  return {
    input,
    employees,
    employeeById,
    brandProcessById,
    brandById,
    processById,
    holidayNameByDate,
    primaryIdsByBp,
    backupIdsByBp,
    primaryBpIdsByEmployee,
    backupBpIdsByEmployee,
    activeBrandProcesses,
  };
}

/** "Glowify · CS" */
export function bpLabel(ctx: EngineContext, brandProcessId: string): string {
  const bp = ctx.brandProcessById[brandProcessId];
  if (!bp) return "Unknown process";
  const brand = ctx.brandById[bp.brandId];
  const process = ctx.processById[bp.processId];
  return `${brand ? brand.name : "?"} · ${process ? process.code : "?"}`;
}

export function employeeName(ctx: EngineContext, employeeId: string): string {
  const e = ctx.employeeById[employeeId];
  return e ? e.name : "Unknown employee";
}

/** Everyone trained on a brand-process: primaries first, then backups. */
export function trainedIds(ctx: EngineContext, brandProcessId: string): string[] {
  const primaries = ctx.primaryIdsByBp[brandProcessId] ?? [];
  const backups = ctx.backupIdsByBp[brandProcessId] ?? [];
  return [...primaries, ...backups];
}

/** An approved leave covering this date, if any. */
export function approvedLeaveOn(ctx: EngineContext, employeeId: string, date: DateStr): Leave | null {
  for (const leave of ctx.input.leaves) {
    if (leave.employeeId !== employeeId || leave.status !== "APPROVED") continue;
    if (date >= leave.startDate && date <= leave.endDate) return leave;
  }
  return null;
}

export function pendingLeaveOn(ctx: EngineContext, employeeId: string, date: DateStr): Leave | null {
  for (const leave of ctx.input.leaves) {
    if (leave.employeeId !== employeeId || leave.status !== "PENDING") continue;
    if (date >= leave.startDate && date <= leave.endDate) return leave;
  }
  return null;
}

// ---------- The working plan: entries keyed by employee and date ----------

export type Plan = Record<string, RosterEntry>;

export function planKey(employeeId: string, date: DateStr): string {
  return `${employeeId}|${date}`;
}

export function planFromEntries(entries: RosterEntry[]): Plan {
  const plan: Plan = {};
  for (const entry of entries) {
    // Copy so the caller's entries are never modified.
    plan[planKey(entry.employeeId, entry.date)] = { ...entry, tasks: [...entry.tasks] };
  }
  return plan;
}

/** Entries sorted by employee code, then date, so output is always in the same order. */
export function entriesFromPlan(ctx: EngineContext, plan: Plan): RosterEntry[] {
  const entries = Object.values(plan);
  entries.sort((a, b) => {
    const codeA = ctx.employeeById[a.employeeId]?.code ?? a.employeeId;
    const codeB = ctx.employeeById[b.employeeId]?.code ?? b.employeeId;
    if (codeA !== codeB) return codeA.localeCompare(codeB);
    return a.date.localeCompare(b.date);
  });
  return entries;
}

export function isWorking(plan: Plan, employeeId: string, date: DateStr): boolean {
  const entry = plan[planKey(employeeId, date)];
  return entry !== undefined && entry.status === "WORK";
}
