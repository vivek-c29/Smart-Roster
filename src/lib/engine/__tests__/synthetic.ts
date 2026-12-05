// A made-up company of any size, shaped like the seed data, for the benchmark and the
// "same output" safety test. No randomness: the same size always gives the same company.
//
// Per pod of 8 people:
//   - 5 single-resource brands (brand i: person i is PRIMARY on CS and NDR, person i+1 is BACKUP).
//     In every 4th pod the first brand has no backup at all (a real single point of failure).
//   - 1 shared brand worked by persons 5, 6 and 7, needing 2 people on CS.
//   - a mix of calendars (open all year / closed on holidays / closed Sundays and holidays),
//     preferred days off and a few leaves.
import type { EngineInput } from "../types";

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const MON_TO_SAT = [1, 2, 3, 4, 5, 6];
const PREFERENCES: number[][] = [[0], [6], [], [1], [0], [], [5], [0]];

export function syntheticCompany(employeeCount: number, month = "2027-01"): EngineInput {
  const input: EngineInput = {
    month,
    pods: [],
    employees: [],
    processes: [
      { id: "CS", code: "CS", name: "Customer Support" },
      { id: "NDR", code: "NDR", name: "NDR" },
    ],
    brands: [],
    brandProcesses: [],
    overrides: [],
    assignments: [],
    holidays: [
      { date: "2027-01-01", name: "New Year's Day" },
      { date: "2027-01-14", name: "Makar Sankranti" },
      { date: "2027-01-26", name: "Republic Day" },
    ],
    leaves: [],
    rules: { maxConsecutiveWorkDays: 10 },
  };

  const podCount = Math.ceil(employeeCount / 8);
  for (let p = 0; p < podCount; p++) {
    const podId = `pod${p}`;
    input.pods.push({ id: podId, name: `Pod ${p}` });

    // People in this pod.
    const ids: string[] = [];
    for (let i = 0; i < 8 && input.employees.length < employeeCount; i++) {
      const id = `E${String(input.employees.length + 1).padStart(4, "0")}`;
      ids.push(id);
      input.employees.push({
        id,
        code: id,
        name: `Person ${id}`,
        podId,
        isPodLead: i === 0,
        maxDailyLoad: 3,
        preferredOffDays: PREFERENCES[i],
        active: true,
      });
    }
    if (ids.length < 2) continue; // a 1-person leftover pod gets no brands

    // Single-resource brands.
    for (let b = 0; b < 5 && b < ids.length; b++) {
      const brandId = `${podId}-brand${b}`;
      input.brands.push({ id: brandId, name: `Brand ${p}.${b}`, podId, active: true });
      const calendarType = (p + b) % 3;
      const weekdays = calendarType === 2 ? MON_TO_SAT : ALL_DAYS;
      const openOnHolidays = calendarType === 0;
      for (const processId of ["CS", "NDR"]) {
        const bpId = `${brandId}-${processId}`;
        input.brandProcesses.push({ id: bpId, brandId, processId, operatingWeekdays: weekdays, openOnHolidays, minStaff: 1 });
        input.assignments.push({ id: `${ids[b]}-${bpId}`, employeeId: ids[b], brandProcessId: bpId, role: "PRIMARY" });
        const noBackup = b === 0 && p % 4 === 0;
        if (!noBackup) {
          const backupId = ids[(b + 1) % ids.length];
          input.assignments.push({ id: `${backupId}-${bpId}`, employeeId: backupId, brandProcessId: bpId, role: "BACKUP" });
        }
      }
    }

    // Shared brand, needs 2 on CS.
    if (ids.length >= 8) {
      const brandId = `${podId}-shared`;
      input.brands.push({ id: brandId, name: `Shared ${p}`, podId, active: true });
      const bpId = `${brandId}-CS`;
      input.brandProcesses.push({ id: bpId, brandId, processId: "CS", operatingWeekdays: ALL_DAYS, openOnHolidays: true, minStaff: 2 });
      for (const person of [ids[5], ids[6], ids[7]]) {
        input.assignments.push({ id: `${person}-${bpId}`, employeeId: person, brandProcessId: bpId, role: "PRIMARY" });
      }
    }

    // Two leaves per pod, spread over the month.
    const day1 = String(4 + (p % 20)).padStart(2, "0");
    const day2 = String(6 + (p % 20)).padStart(2, "0");
    input.leaves.push({ id: `${podId}-L1`, employeeId: ids[1], startDate: `${month}-${day1}`, endDate: `${month}-${day1}`, type: "SICK", status: "APPROVED" });
    input.leaves.push({ id: `${podId}-L2`, employeeId: ids[ids.length - 1], startDate: `${month}-${day2}`, endDate: `${month}-${day2}`, type: "PLANNED", status: "APPROVED" });
  }

  return input;
}
