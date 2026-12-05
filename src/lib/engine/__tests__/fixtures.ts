// Small helpers to build test inputs by hand. February 2027 is used by default because it
// starts on a Monday and has exactly 4 full weeks, which keeps expectations easy to read.
import type { AssignmentRole, EngineInput, LeaveStatus, LeaveType } from "../types";

export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
export const MON_TO_SAT = [1, 2, 3, 4, 5, 6];

export function emptyInput(month = "2027-02"): EngineInput {
  return {
    month,
    pods: [{ id: "pod1", name: "Pod One" }],
    employees: [],
    processes: [
      { id: "CS", code: "CS", name: "Customer Support" },
      { id: "NDR", code: "NDR", name: "NDR" },
    ],
    brands: [],
    brandProcesses: [],
    overrides: [],
    assignments: [],
    holidays: [],
    leaves: [],
    rules: { maxConsecutiveWorkDays: 10 },
  };
}

export function addEmployee(
  input: EngineInput,
  id: string,
  options: { preferredOffDays?: number[]; maxDailyLoad?: number; podId?: string } = {},
): void {
  input.employees.push({
    id,
    code: id,
    name: `Employee ${id}`,
    podId: options.podId ?? "pod1",
    isPodLead: false,
    maxDailyLoad: options.maxDailyLoad ?? 3,
    preferredOffDays: options.preferredOffDays ?? [],
    active: true,
  });
}

/** Adds a brand (if new) and a brand-process. Process defaults to CS. */
export function addBrandProcess(
  input: EngineInput,
  id: string,
  options: {
    brand?: string;
    process?: string;
    weekdays?: number[];
    openOnHolidays?: boolean;
    minStaff?: number;
  } = {},
): void {
  const brandId = options.brand ?? `brand-${id}`;
  if (!input.brands.some((b) => b.id === brandId)) {
    input.brands.push({ id: brandId, name: brandId, podId: "pod1", active: true });
  }
  input.brandProcesses.push({
    id,
    brandId,
    processId: options.process ?? "CS",
    operatingWeekdays: options.weekdays ?? ALL_DAYS,
    openOnHolidays: options.openOnHolidays ?? true,
    minStaff: options.minStaff ?? 1,
  });
}

export function assign(input: EngineInput, employeeId: string, bpId: string, role: AssignmentRole): void {
  input.assignments.push({ id: `${employeeId}-${bpId}`, employeeId, brandProcessId: bpId, role });
}

export function addLeave(
  input: EngineInput,
  id: string,
  employeeId: string,
  startDate: string,
  endDate: string,
  type: LeaveType = "PLANNED",
  status: LeaveStatus = "APPROVED",
): void {
  input.leaves.push({ id, employeeId, startDate, endDate, type, status });
}

/** Deep copy, so a test can change a "new" input without touching the old one. */
export function copyInput(input: EngineInput): EngineInput {
  return JSON.parse(JSON.stringify(input));
}
