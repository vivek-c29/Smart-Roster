// Sample data: 32 employees, 4 pods, 22 brands (18 single-resource ≈ 82%, 4 multi-employee).
// All names are fictional. Run with: npx prisma db seed
//
// Demo cases built in on purpose:
// - Glowify (Riya): 365-day CS, sole agent, NO trained backup → unavoidable weekly-off gap (risk report HIGH)
// - PetPals (Rohit) and his backup Ishita both prefer Sunday off, but PetPals CS runs 365 days →
//   they can't both be off on Sunday, so one preference is overridden (SOFT, with a reason)
// - FitFuel: 3 employees on 3 different processes
// - SnapKart: 2 employees SHARE CS, needs 2 on Mondays (CoverageOverride) + 1 on NDR
// - Ananya covers 2 brands (AuraJewels + LittleSprout); her leave on 11-12 Jan creates gaps across brands
// - Republic Day (26 Jan): 365-day processes stay open (comp-off earned), others close
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

// ---------- Calendar presets (from the brief) ----------
type Calendar = { weekdays: number[]; openOnHolidays: boolean };
const ALL_365: Calendar = { weekdays: [0, 1, 2, 3, 4, 5, 6], openOnHolidays: true };
const HOLIDAYS_OFF: Calendar = { weekdays: [0, 1, 2, 3, 4, 5, 6], openOnHolidays: false };
const SUN_HOLIDAYS_OFF: Calendar = { weekdays: [1, 2, 3, 4, 5, 6], openOnHolidays: false };

const PROCESSES = [
  { code: "CS", name: "Customer Support" },
  { code: "ACC", name: "Abandoned Cart Conversion" },
  { code: "NDR", name: "Non-Delivery Report Management" },
  { code: "RET", name: "Retention" },
  { code: "COD", name: "COD Order Verification" },
];

// ---------- People ----------
// [code, name, preferredOffDays, isPodLead?]
type Person = [string, string, number[], boolean?];

const PODS: { name: string; people: Person[] }[] = [
  {
    name: "Pod Alpha",
    people: [
      ["A01", "Neha Sharma", [0], true],
      ["A02", "Riya Kapoor", [0]],
      ["A03", "Aman Verma", [6]],
      ["A04", "Sneha Iyer", [0]],
      ["A05", "Rohit Mehta", [0]],
      ["A06", "Pooja Nair", [3]],
      ["A07", "Karan Malhotra", [0]],
      ["A08", "Ishita Rao", [0]],
    ],
  },
  {
    name: "Pod Beta",
    people: [
      ["B01", "Arjun Singh", [0], true],
      ["B02", "Kavya Reddy", [2]],
      ["B03", "Vikram Joshi", [0]],
      ["B04", "Ananya Das", [1]],
      ["B05", "Siddharth Kulkarni", [0]],
      ["B06", "Meera Pillai", [4]],
      ["B07", "Farhan Ali", [5]],
      ["B08", "Tanvi Desai", [0]],
    ],
  },
  {
    name: "Pod Gamma",
    people: [
      ["C01", "Priya Menon", [0], true],
      ["C02", "Rahul Gupta", [0]],
      ["C03", "Divya Bhat", [3]],
      ["C04", "Nikhil Saxena", [0]],
      ["C05", "Aisha Khan", [5]],
      ["C06", "Manish Yadav", [2]],
      ["C07", "Shreya Ghosh", [0]],
      ["C08", "Harsh Patel", [1]],
    ],
  },
  {
    name: "Pod Delta",
    people: [
      ["D01", "Sameer Bose", [0], true],
      ["D02", "Gaurav Mishra", [6]],
      ["D03", "Ritu Agarwal", [0]],
      ["D04", "Deepak Sinha", [4]],
      ["D05", "Simran Kaur", [1]],
      ["D06", "Yash Thakur", [3]],
      ["D07", "Nisha Pandey", [0]],
      ["D08", "Kunal Shah", [2]],
    ],
  },
];

// ---------- Brands ----------
// Each process lists its calendar, min staff, PRIMARY employee codes and BACKUP employee codes.
type ProcessSpec = {
  code: string;
  calendar: Calendar;
  minStaff?: number;
  primary: string[];
  backup?: string[];
  overrides?: { weekday?: number; date?: string; minStaff: number; note: string }[];
};
type BrandSpec = { name: string; pod: string; processes: ProcessSpec[] };

const BRANDS: BrandSpec[] = [
  // ----- Pod Alpha -----
  {
    name: "Glowify",
    pod: "Pod Alpha",
    processes: [
      { code: "CS", calendar: ALL_365, primary: ["A02"] }, // no backup on purpose
      { code: "NDR", calendar: SUN_HOLIDAYS_OFF, primary: ["A02"] },
    ],
  },
  {
    name: "UrbanThread",
    pod: "Pod Alpha",
    processes: [
      { code: "CS", calendar: HOLIDAYS_OFF, primary: ["A03"], backup: ["A01"] },
      { code: "ACC", calendar: SUN_HOLIDAYS_OFF, primary: ["A03"], backup: ["A01"] },
    ],
  },
  {
    name: "BrewBox",
    pod: "Pod Alpha",
    processes: [
      { code: "CS", calendar: SUN_HOLIDAYS_OFF, primary: ["A04"], backup: ["A08"] },
      { code: "RET", calendar: SUN_HOLIDAYS_OFF, primary: ["A04"], backup: ["A01"] },
    ],
  },
  {
    name: "PetPals",
    pod: "Pod Alpha",
    processes: [
      { code: "CS", calendar: ALL_365, primary: ["A05"], backup: ["A08"] },
      { code: "NDR", calendar: HOLIDAYS_OFF, primary: ["A05"], backup: ["A01"] },
    ],
  },
  {
    name: "FitFuel", // multi: 3 employees, 3 different processes
    pod: "Pod Alpha",
    processes: [
      { code: "CS", calendar: ALL_365, primary: ["A06"], backup: ["A07"] },
      { code: "ACC", calendar: HOLIDAYS_OFF, primary: ["A07"], backup: ["A06"] },
      { code: "NDR", calendar: SUN_HOLIDAYS_OFF, primary: ["A08"], backup: ["A07"] },
    ],
  },

  // ----- Pod Beta -----
  {
    name: "NestHome",
    pod: "Pod Beta",
    processes: [
      { code: "CS", calendar: HOLIDAYS_OFF, primary: ["B02"], backup: ["B08"] },
      { code: "ACC", calendar: HOLIDAYS_OFF, primary: ["B02"], backup: ["B01"] },
    ],
  },
  {
    name: "ZestBites",
    pod: "Pod Beta",
    processes: [
      { code: "CS", calendar: SUN_HOLIDAYS_OFF, primary: ["B03"], backup: ["B01"] },
      { code: "COD", calendar: SUN_HOLIDAYS_OFF, primary: ["B03"], backup: ["B01"] },
    ],
  },
  {
    name: "AuraJewels",
    pod: "Pod Beta",
    processes: [{ code: "CS", calendar: ALL_365, primary: ["B04"], backup: ["B08"] }],
  },
  {
    name: "LittleSprout", // also handled by Ananya (B04): one employee across two brands
    pod: "Pod Beta",
    processes: [{ code: "CS", calendar: SUN_HOLIDAYS_OFF, primary: ["B04"] }],
  },
  {
    name: "PureLeaf",
    pod: "Pod Beta",
    processes: [
      { code: "CS", calendar: HOLIDAYS_OFF, primary: ["B05"], backup: ["B01"] },
      { code: "RET", calendar: SUN_HOLIDAYS_OFF, primary: ["B05"], backup: ["B01"] },
    ],
  },
  {
    name: "SnapKart", // multi: 2 employees SHARE CS (2 needed on Mondays) + 1 on NDR
    pod: "Pod Beta",
    processes: [
      {
        code: "CS",
        calendar: ALL_365,
        minStaff: 1,
        primary: ["B06", "B07"],
        backup: ["B08"],
        overrides: [{ weekday: 1, minStaff: 2, note: "Monday post-weekend ticket surge" }],
      },
      { code: "NDR", calendar: SUN_HOLIDAYS_OFF, primary: ["B08"], backup: ["B07"] },
    ],
  },

  // ----- Pod Gamma -----
  {
    name: "VeloRide",
    pod: "Pod Gamma",
    processes: [
      { code: "CS", calendar: SUN_HOLIDAYS_OFF, primary: ["C02"], backup: ["C08"] },
      { code: "NDR", calendar: SUN_HOLIDAYS_OFF, primary: ["C02"], backup: ["C08"] },
    ],
  },
  {
    name: "BloomBox",
    pod: "Pod Gamma",
    processes: [
      { code: "CS", calendar: ALL_365, primary: ["C03"], backup: ["C08"] },
      { code: "ACC", calendar: ALL_365, primary: ["C03"], backup: ["C08"] },
    ],
  },
  {
    name: "CraftNook",
    pod: "Pod Gamma",
    processes: [{ code: "CS", calendar: HOLIDAYS_OFF, primary: ["C04"], backup: ["C01"] }],
  },
  {
    name: "MintMart", // Nikhil (C04) again: three brand-processes in total = his load limit
    pod: "Pod Gamma",
    processes: [
      { code: "CS", calendar: SUN_HOLIDAYS_OFF, primary: ["C04"], backup: ["C01"] },
      { code: "COD", calendar: SUN_HOLIDAYS_OFF, primary: ["C04"], backup: ["C01"] },
    ],
  },
  {
    name: "SoleStreet",
    pod: "Pod Gamma",
    processes: [
      { code: "CS", calendar: HOLIDAYS_OFF, primary: ["C05"], backup: ["C01"] },
      { code: "RET", calendar: HOLIDAYS_OFF, primary: ["C05"], backup: ["C01"] },
    ],
  },
  {
    name: "HydraSkin", // multi: 2 employees, different processes
    pod: "Pod Gamma",
    processes: [
      { code: "CS", calendar: ALL_365, primary: ["C06"], backup: ["C07", "C08"] },
      { code: "ACC", calendar: SUN_HOLIDAYS_OFF, primary: ["C07"], backup: ["C06"] },
      { code: "NDR", calendar: SUN_HOLIDAYS_OFF, primary: ["C07"], backup: ["C06"] },
    ],
  },

  // ----- Pod Delta -----
  {
    name: "TinyToes",
    pod: "Pod Delta",
    processes: [
      { code: "CS", calendar: HOLIDAYS_OFF, primary: ["D02"], backup: ["D08"] },
      { code: "NDR", calendar: SUN_HOLIDAYS_OFF, primary: ["D02"], backup: ["D08"] },
    ],
  },
  {
    name: "SpiceRoute",
    pod: "Pod Delta",
    processes: [
      { code: "CS", calendar: SUN_HOLIDAYS_OFF, primary: ["D03"], backup: ["D01"] },
      { code: "COD", calendar: SUN_HOLIDAYS_OFF, primary: ["D03"], backup: ["D01"] },
      { code: "ACC", calendar: SUN_HOLIDAYS_OFF, primary: ["D03"], backup: ["D01"] },
    ],
  },
  {
    name: "LumaLights",
    pod: "Pod Delta",
    processes: [{ code: "CS", calendar: ALL_365, primary: ["D04"], backup: ["D08"] }],
  },
  {
    name: "CloudNine",
    pod: "Pod Delta",
    processes: [{ code: "CS", calendar: HOLIDAYS_OFF, primary: ["D07"], backup: ["D08"] }],
  },
  {
    name: "GreenCart", // multi: 2 employees, different processes, backing each other up
    pod: "Pod Delta",
    processes: [
      { code: "CS", calendar: ALL_365, primary: ["D05"], backup: ["D06"] },
      { code: "COD", calendar: ALL_365, primary: ["D06"], backup: ["D05"] },
    ],
  },
];

// ---------- Holidays (sample, editable in the app) ----------
const HOLIDAYS = [
  { date: "2027-01-01", name: "New Year's Day" },
  { date: "2027-01-14", name: "Makar Sankranti" },
  { date: "2027-01-26", name: "Republic Day" },
  { date: "2027-03-22", name: "Holi" },
  { date: "2027-08-15", name: "Independence Day" },
  { date: "2027-10-02", name: "Gandhi Jayanti" },
  { date: "2027-10-29", name: "Diwali" },
  { date: "2027-12-25", name: "Christmas" },
  // 2028, so a manager can plan into next year without adding holidays first.
  // Holi and Diwali follow the lunar calendar: these dates are approximate, edit them in Setup.
  { date: "2028-01-01", name: "New Year's Day" },
  { date: "2028-01-15", name: "Makar Sankranti" },
  { date: "2028-01-26", name: "Republic Day" },
  { date: "2028-03-11", name: "Holi" },
  { date: "2028-08-15", name: "Independence Day" },
  { date: "2028-10-02", name: "Gandhi Jayanti" },
  { date: "2028-10-17", name: "Diwali" },
  { date: "2028-12-25", name: "Christmas" },
];

// ---------- Leaves for the demo month (January 2027) ----------
const LEAVES = [
  { code: "A04", start: "2027-01-18", end: "2027-01-20", type: "PLANNED", note: "Family function" },
  { code: "B03", start: "2027-01-07", end: "2027-01-07", type: "SICK", note: "Fever" },
  { code: "B04", start: "2027-01-11", end: "2027-01-12", type: "PLANNED", note: "Personal work" },
  { code: "C03", start: "2027-01-04", end: "2027-01-04", type: "COMP_OFF", note: "Worked on 25 Dec" },
  { code: "D05", start: "2027-01-21", end: "2027-01-22", type: "PLANNED", note: "Travel" },
  { code: "C06", start: "2027-01-28", end: "2027-01-28", type: "PLANNED", note: "Pending approval" },
] as const;

async function main(): Promise<void> {
  console.log("Clearing old data...");
  await prisma.rosterTask.deleteMany();
  await prisma.rosterEntry.deleteMany();
  await prisma.roster.deleteMany();
  await prisma.leave.deleteMany();
  await prisma.assignment.deleteMany();
  await prisma.coverageOverride.deleteMany();
  await prisma.brandProcess.deleteMany();
  await prisma.brand.deleteMany();
  await prisma.process.deleteMany();
  await prisma.employee.deleteMany();
  await prisma.pod.deleteMany();
  await prisma.holiday.deleteMany();
  await prisma.rosterSettings.deleteMany();

  console.log("Creating roster rules...");
  await prisma.rosterSettings.create({ data: { id: "default", maxConsecutiveWorkDays: 10 } });

  console.log("Creating processes...");
  const processIdByCode: Record<string, string> = {};
  for (const p of PROCESSES) {
    const created = await prisma.process.create({ data: p });
    processIdByCode[p.code] = created.id;
  }

  console.log("Creating pods and employees...");
  const podIdByName: Record<string, string> = {};
  const employeeIdByCode: Record<string, string> = {};
  for (const pod of PODS) {
    const createdPod = await prisma.pod.create({ data: { name: pod.name } });
    podIdByName[pod.name] = createdPod.id;
    for (const [code, name, preferredOffDays, isPodLead] of pod.people) {
      const e = await prisma.employee.create({
        data: { code, name, preferredOffDays, isPodLead: isPodLead ?? false, podId: createdPod.id },
      });
      employeeIdByCode[code] = e.id;
    }
  }

  console.log("Creating brands, processes, rules and assignments...");
  for (const brand of BRANDS) {
    const createdBrand = await prisma.brand.create({
      data: { name: brand.name, podId: podIdByName[brand.pod] },
    });
    for (const spec of brand.processes) {
      const bp = await prisma.brandProcess.create({
        data: {
          brandId: createdBrand.id,
          processId: processIdByCode[spec.code],
          operatingWeekdays: spec.calendar.weekdays,
          openOnHolidays: spec.calendar.openOnHolidays,
          minStaff: spec.minStaff ?? 1,
        },
      });
      for (const code of spec.primary) {
        await prisma.assignment.create({
          data: { employeeId: employeeIdByCode[code], brandProcessId: bp.id, role: "PRIMARY" },
        });
      }
      for (const code of spec.backup ?? []) {
        await prisma.assignment.create({
          data: { employeeId: employeeIdByCode[code], brandProcessId: bp.id, role: "BACKUP" },
        });
      }
      for (const o of spec.overrides ?? []) {
        await prisma.coverageOverride.create({ data: { brandProcessId: bp.id, ...o } });
      }
    }
  }

  console.log("Creating holidays and leaves...");
  await prisma.holiday.createMany({ data: HOLIDAYS });
  for (const l of LEAVES) {
    await prisma.leave.create({
      data: {
        employeeId: employeeIdByCode[l.code],
        startDate: l.start,
        endDate: l.end,
        type: l.type,
        status: l.note === "Pending approval" ? "PENDING" : "APPROVED",
        note: l.note,
      },
    });
  }

  const counts = {
    pods: await prisma.pod.count(),
    employees: await prisma.employee.count(),
    brands: await prisma.brand.count(),
    brandProcesses: await prisma.brandProcess.count(),
    assignments: await prisma.assignment.count(),
    holidays: await prisma.holiday.count(),
    leaves: await prisma.leave.count(),
  };
  console.log("Seed complete:", counts);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
