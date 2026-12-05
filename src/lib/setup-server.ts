// Server-only code for the setup pages: read table rows, and create / update / delete records.
// Each entity has its own small, explicit block so the database rules are easy to follow.
import { prisma } from "./db";
import { UserError } from "./api";
import { WEEKDAY_NAMES, calendarPresetName } from "./labels";
import type { EntityKey, FormValues, Option, OptionLists, SetupRow } from "./setup-config";
import { monthsAround } from "./month";
import type { MonthStr } from "./engine/types";

// ---------- Reading values from a submitted form ----------
// Like Pydantic validation in FastAPI, but written out by hand.

function readText(values: FormValues, name: string, label: string, required: boolean): string | null {
  const raw = values[name];
  const text = typeof raw === "string" ? raw.trim() : raw === null || raw === undefined ? "" : String(raw);
  if (text === "") {
    if (required) throw new UserError(`${label} is required.`);
    return null;
  }
  return text;
}

function readRequiredText(values: FormValues, name: string, label: string): string {
  const text = readText(values, name, label, true);
  if (text === null) throw new UserError(`${label} is required.`);
  return text;
}

function readInt(values: FormValues, name: string, label: string, min: number, max: number): number {
  const n = Number(values[name]);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new UserError(`${label} must be a whole number from ${min} to ${max}.`);
  }
  return n;
}

function readBool(values: FormValues, name: string): boolean {
  return values[name] === true;
}

function readWeekdays(values: FormValues, name: string): number[] {
  const raw = values[name];
  if (!Array.isArray(raw)) return [];
  const days: number[] = [];
  for (const d of raw) {
    if (Number.isInteger(d) && d >= 0 && d <= 6 && !days.includes(d)) days.push(d);
  }
  return days.sort();
}

function readDate(values: FormValues, name: string, label: string, required: boolean): string | null {
  const text = readText(values, name, label, required);
  if (text === null) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) throw new UserError(`${label} must be a date like 2027-01-26.`);
  return text;
}

function readChoice<T extends string>(values: FormValues, name: string, label: string, allowed: T[]): T {
  const raw = values[name];
  for (const choice of allowed) {
    if (raw === choice) return choice;
  }
  throw new UserError(`${label} must be one of: ${allowed.join(", ")}.`);
}

function yesNo(value: boolean): string {
  return value ? "Yes" : "No";
}

function dayList(days: number[]): string {
  if (days.length === 0) return "-";
  return days.map((d) => WEEKDAY_NAMES[d]).join(", ");
}

// ---------- Choices for select fields ----------

export async function loadOptionLists(): Promise<OptionLists> {
  const [pods, employees, brands, processes, brandProcesses] = await Promise.all([
    prisma.pod.findMany({ orderBy: { name: "asc" } }),
    prisma.employee.findMany({ orderBy: { code: "asc" } }),
    prisma.brand.findMany({ orderBy: { name: "asc" } }),
    prisma.process.findMany({ orderBy: { code: "asc" } }),
    prisma.brandProcess.findMany({ include: { brand: true, process: true } }),
  ]);

  const bpOptions: Option[] = brandProcesses.map((bp) => ({
    value: bp.id,
    label: `${bp.brand.name} · ${bp.process.code}`,
  }));
  bpOptions.sort((a, b) => a.label.localeCompare(b.label));

  return {
    pods: pods.map((p) => ({ value: p.id, label: p.name })),
    employees: employees.map((e) => ({ value: e.id, label: `${e.code} · ${e.name}` })),
    brands: brands.map((b) => ({ value: b.id, label: b.name })),
    processes: processes.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}` })),
    brandProcesses: bpOptions,
  };
}

// ---------- Table rows ----------

export async function loadSetupRows(entity: EntityKey): Promise<SetupRow[]> {
  if (entity === "pods") {
    const pods = await prisma.pod.findMany({
      orderBy: { name: "asc" },
      include: { employees: true, brands: true },
    });
    return pods.map((p) => {
      const lead = p.employees.find((e) => e.isPodLead);
      return {
        id: p.id,
        values: { name: p.name },
        display: {
          name: p.name,
          lead: lead ? lead.name : "(none)",
          employees: String(p.employees.length),
          brands: String(p.brands.length),
        },
      };
    });
  }

  if (entity === "employees") {
    const employees = await prisma.employee.findMany({
      orderBy: { code: "asc" },
      include: {
        pod: true,
        assignments: { include: { brandProcess: { include: { brand: true, process: true } } } },
      },
    });
    return employees.map((e) => {
      const duties = e.assignments.map((a) => {
        const role = a.role === "PRIMARY" ? "P" : "B";
        return `${a.brandProcess.brand.name} ${a.brandProcess.process.code} (${role})`;
      });
      return {
        id: e.id,
        values: {
          code: e.code,
          name: e.name,
          podId: e.podId,
          isPodLead: e.isPodLead,
          maxDailyLoad: e.maxDailyLoad,
          preferredOffDays: e.preferredOffDays,
          active: e.active,
        },
        display: {
          code: e.code,
          name: e.isPodLead ? `${e.name} ★ lead` : e.name,
          pod: e.pod.name,
          maxDailyLoad: String(e.maxDailyLoad),
          preferredOffDays: dayList(e.preferredOffDays),
          assignments: duties.length > 0 ? duties.join(", ") : "(none)",
          active: yesNo(e.active),
        },
      };
    });
  }

  if (entity === "processes") {
    const processes = await prisma.process.findMany({
      orderBy: { code: "asc" },
      include: { brandProcesses: true },
    });
    return processes.map((p) => ({
      id: p.id,
      values: { code: p.code, name: p.name },
      display: { code: p.code, name: p.name, brands: String(p.brandProcesses.length) },
    }));
  }

  if (entity === "brands") {
    const brands = await prisma.brand.findMany({
      orderBy: { name: "asc" },
      include: { pod: true, processes: { include: { process: true, assignments: true } } },
    });
    return brands.map((b) => {
      const people = new Set<string>();
      for (const bp of b.processes) {
        for (const a of bp.assignments) {
          if (a.role === "PRIMARY") people.add(a.employeeId);
        }
      }
      return {
        id: b.id,
        values: { name: b.name, podId: b.podId, active: b.active },
        display: {
          name: b.name,
          pod: b.pod.name,
          processes: b.processes.map((bp) => bp.process.code).join(", ") || "(none)",
          people: `${people.size} primary`,
          active: yesNo(b.active),
        },
      };
    });
  }

  if (entity === "brand-processes") {
    const bps = await prisma.brandProcess.findMany({
      include: { brand: true, process: true, overrides: true, assignments: true },
    });
    bps.sort((a, b) => `${a.brand.name} ${a.process.code}`.localeCompare(`${b.brand.name} ${b.process.code}`));
    return bps.map((bp) => {
      let primaries = 0;
      let backups = 0;
      for (const a of bp.assignments) {
        if (a.role === "PRIMARY") primaries += 1;
        else backups += 1;
      }
      return {
        id: bp.id,
        values: {
          brandId: bp.brandId,
          processId: bp.processId,
          operatingWeekdays: bp.operatingWeekdays,
          openOnHolidays: bp.openOnHolidays,
          minStaff: bp.minStaff,
        },
        display: {
          brand: bp.brand.name,
          process: bp.process.code,
          calendar: calendarPresetName(bp.operatingWeekdays, bp.openOnHolidays),
          minStaff: String(bp.minStaff),
          overrides: String(bp.overrides.length),
          people: `${primaries} / ${backups}`,
        },
      };
    });
  }

  if (entity === "overrides") {
    const overrides = await prisma.coverageOverride.findMany({
      include: { brandProcess: { include: { brand: true, process: true } } },
    });
    return overrides.map((o) => ({
      id: o.id,
      values: {
        brandProcessId: o.brandProcessId,
        date: o.date,
        weekday: o.weekday === null ? null : String(o.weekday),
        minStaff: o.minStaff,
        note: o.note,
      },
      display: {
        brandProcess: `${o.brandProcess.brand.name} · ${o.brandProcess.process.code}`,
        when: o.date !== null ? o.date : `Every ${WEEKDAY_NAMES[o.weekday ?? 0]}`,
        minStaff: String(o.minStaff),
        note: o.note ?? "",
      },
    }));
  }

  if (entity === "assignments") {
    const assignments = await prisma.assignment.findMany({
      include: {
        employee: { include: { pod: true } },
        brandProcess: { include: { brand: true, process: true } },
      },
    });
    assignments.sort((a, b) => a.employee.code.localeCompare(b.employee.code));
    return assignments.map((a) => ({
      id: a.id,
      values: { employeeId: a.employeeId, brandProcessId: a.brandProcessId, role: a.role },
      display: {
        employee: `${a.employee.code} · ${a.employee.name}`,
        brandProcess: `${a.brandProcess.brand.name} · ${a.brandProcess.process.code}`,
        role: a.role === "PRIMARY" ? "Primary" : "Backup",
        pod: a.employee.pod.name,
      },
    }));
  }

  if (entity === "holidays") {
    const holidays = await prisma.holiday.findMany({ orderBy: { date: "asc" } });
    return holidays.map((h) => ({
      id: h.id,
      values: { date: h.date, name: h.name },
      display: { date: h.date, name: h.name },
    }));
  }

  // leaves
  const leaves = await prisma.leave.findMany({ orderBy: { startDate: "asc" }, include: { employee: true } });
  return leaves.map((l) => ({
    id: l.id,
    values: {
      employeeId: l.employeeId,
      startDate: l.startDate,
      endDate: l.endDate,
      type: l.type,
      status: l.status,
      note: l.note,
    },
    display: {
      employee: `${l.employee.code} · ${l.employee.name}`,
      dates: l.startDate === l.endDate ? l.startDate : `${l.startDate} → ${l.endDate}`,
      type: l.type.replace("_", "-").toLowerCase(),
      status: l.status.toLowerCase(),
      note: l.note ?? "",
    },
  }));
}

// ---------- Create and update ----------

/**
 * Create (id = null) or update (id given) one record.
 * Every branch checks the input, then makes one Prisma call.
 */
export async function saveEntity(entity: EntityKey, id: string | null, values: FormValues): Promise<void> {
  if (entity === "pods") {
    const data = { name: readRequiredText(values, "name", "Name") };
    if (id) await prisma.pod.update({ where: { id }, data });
    else await prisma.pod.create({ data });
    return;
  }

  if (entity === "employees") {
    const data = {
      code: readRequiredText(values, "code", "Code"),
      name: readRequiredText(values, "name", "Name"),
      podId: readRequiredText(values, "podId", "Pod"),
      isPodLead: readBool(values, "isPodLead"),
      maxDailyLoad: readInt(values, "maxDailyLoad", "Max load", 1, 10),
      preferredOffDays: readWeekdays(values, "preferredOffDays"),
      active: readBool(values, "active"),
    };
    // A pod has one lead: making someone lead removes the flag from the others in that pod.
    await prisma.$transaction(async (tx) => {
      const saved = id
        ? await tx.employee.update({ where: { id }, data })
        : await tx.employee.create({ data });
      if (data.isPodLead) {
        await tx.employee.updateMany({
          where: { podId: data.podId, id: { not: saved.id } },
          data: { isPodLead: false },
        });
      }
    });
    return;
  }

  if (entity === "processes") {
    const data = {
      code: readRequiredText(values, "code", "Code").toUpperCase(),
      name: readRequiredText(values, "name", "Name"),
    };
    if (id) await prisma.process.update({ where: { id }, data });
    else await prisma.process.create({ data });
    return;
  }

  if (entity === "brands") {
    const data = {
      name: readRequiredText(values, "name", "Name"),
      podId: readRequiredText(values, "podId", "Pod"),
      active: readBool(values, "active"),
    };
    if (id) await prisma.brand.update({ where: { id }, data });
    else await prisma.brand.create({ data });
    return;
  }

  if (entity === "brand-processes") {
    const data = {
      brandId: readRequiredText(values, "brandId", "Brand"),
      processId: readRequiredText(values, "processId", "Process"),
      operatingWeekdays: readWeekdays(values, "operatingWeekdays"),
      openOnHolidays: readBool(values, "openOnHolidays"),
      minStaff: readInt(values, "minStaff", "Minimum staff", 0, 20),
    };
    if (data.operatingWeekdays.length === 0) throw new UserError("Pick at least one operating day.");
    if (id) await prisma.brandProcess.update({ where: { id }, data });
    else await prisma.brandProcess.create({ data });
    return;
  }

  if (entity === "overrides") {
    const date = readDate(values, "date", "Date", false);
    const weekdayText = readText(values, "weekday", "Weekday", false);
    if ((date === null) === (weekdayText === null)) {
      throw new UserError("Fill in either a date or a weekday (exactly one).");
    }
    let weekday: number | null = null;
    if (weekdayText !== null) {
      weekday = Number(weekdayText);
      if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) throw new UserError("Pick a valid weekday.");
    }
    const data = {
      brandProcessId: readRequiredText(values, "brandProcessId", "Brand-process"),
      date,
      weekday,
      minStaff: readInt(values, "minStaff", "Minimum staff", 0, 20),
      note: readText(values, "note", "Note", false),
    };
    if (id) await prisma.coverageOverride.update({ where: { id }, data });
    else await prisma.coverageOverride.create({ data });
    return;
  }

  if (entity === "assignments") {
    const data = {
      employeeId: readRequiredText(values, "employeeId", "Employee"),
      brandProcessId: readRequiredText(values, "brandProcessId", "Brand-process"),
      role: readChoice(values, "role", "Role", ["PRIMARY", "BACKUP"]),
    };
    if (id) await prisma.assignment.update({ where: { id }, data });
    else await prisma.assignment.create({ data });
    return;
  }

  if (entity === "holidays") {
    const date = readDate(values, "date", "Date", true);
    const data = { date: date ?? "", name: readRequiredText(values, "name", "Name") };
    if (id) await prisma.holiday.update({ where: { id }, data });
    else await prisma.holiday.create({ data });
    return;
  }

  // leaves
  const data = readLeave(values);
  if (id) await prisma.leave.update({ where: { id }, data });
  else await prisma.leave.create({ data });
}

/** Leave fields are also used by the Changes page (what-if), so they get their own reader. */
export function readLeave(values: FormValues): {
  employeeId: string;
  startDate: string;
  endDate: string;
  type: "PLANNED" | "SICK" | "COMP_OFF";
  status: "APPROVED" | "PENDING" | "REJECTED";
  note: string | null;
} {
  const startDate = readDate(values, "startDate", "From", true) ?? "";
  const endDate = readDate(values, "endDate", "To", true) ?? "";
  if (endDate < startDate) throw new UserError("The leave must end on or after its start date.");
  return {
    employeeId: readRequiredText(values, "employeeId", "Employee"),
    startDate,
    endDate,
    type: readChoice(values, "type", "Type", ["PLANNED", "SICK", "COMP_OFF"]),
    status: readChoice(values, "status", "Status", ["APPROVED", "PENDING", "REJECTED"]),
    note: readText(values, "note", "Note", false),
  };
}

// ---------- Delete ----------

export async function deleteEntity(entity: EntityKey, id: string): Promise<void> {
  if (entity === "pods") await prisma.pod.delete({ where: { id } });
  else if (entity === "employees") await prisma.employee.delete({ where: { id } });
  else if (entity === "processes") await prisma.process.delete({ where: { id } });
  else if (entity === "brands") await prisma.brand.delete({ where: { id } });
  else if (entity === "brand-processes") await prisma.brandProcess.delete({ where: { id } });
  else if (entity === "overrides") await prisma.coverageOverride.delete({ where: { id } });
  else if (entity === "assignments") await prisma.assignment.delete({ where: { id } });
  else if (entity === "holidays") await prisma.holiday.delete({ where: { id } });
  else await prisma.leave.delete({ where: { id } });
}

// ---------- Which saved months can a change touch? ----------

/**
 * For leaves and holidays: the months around the old and new dates (see monthsAround), so only
 * those saved rosters are re-checked. For everything else (rules, assignments, people):
 * undefined, meaning every saved month.
 */
export async function monthsTouched(entity: EntityKey, id: string | null, values: FormValues | null): Promise<MonthStr[] | undefined> {
  if (entity !== "leaves" && entity !== "holidays") return undefined;

  const ranges: { start: string; end: string }[] = [];
  if (id && entity === "leaves") {
    const old = await prisma.leave.findUnique({ where: { id } });
    if (old) ranges.push({ start: old.startDate, end: old.endDate });
  }
  if (id && entity === "holidays") {
    const old = await prisma.holiday.findUnique({ where: { id } });
    if (old) ranges.push({ start: old.date, end: old.date });
  }
  if (values) {
    const start = String(entity === "leaves" ? values.startDate ?? "" : values.date ?? "");
    const end = String(entity === "leaves" ? values.endDate ?? "" : values.date ?? "");
    // Bad dates: return "all months"; saveEntity will reject the input with a clear message anyway.
    if (!DATE_PATTERN.test(start) || !DATE_PATTERN.test(end) || end < start) return undefined;
    ranges.push({ start, end });
  }

  const months: MonthStr[] = [];
  for (const range of ranges) {
    for (const month of monthsAround(range.start, range.end)) {
      if (!months.includes(month)) months.push(month);
    }
  }
  return months;
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
