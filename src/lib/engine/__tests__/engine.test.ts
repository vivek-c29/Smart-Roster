import { describe, expect, it } from "vitest";
import {
  analyzeRisk,
  applySuggestion,
  coverageSummary,
  employeeImpact,
  fairnessReport,
  editEntry,
  generateRoster,
  previewChange,
  validateRoster,
  type RosterEntry,
} from "../index";
import { monthWeeks, requiredStaff } from "../calendar";
import { buildContext } from "../context";
import {
  ALL_DAYS,
  MON_TO_SAT,
  addBrandProcess,
  addEmployee,
  addLeave,
  assign,
  copyInput,
  emptyInput,
} from "./fixtures";

function entryOf(entries: RosterEntry[], employeeId: string, date: string): RosterEntry {
  const entry = entries.find((e) => e.employeeId === employeeId && e.date === date);
  if (!entry) throw new Error(`No entry for ${employeeId} on ${date}`);
  return entry;
}

function offDays(entries: RosterEntry[], employeeId: string): string[] {
  return entries.filter((e) => e.employeeId === employeeId && e.status === "WEEKLY_OFF").map((e) => e.date);
}

describe("calendar", () => {
  it("applies the three calendar presets and holidays", () => {
    const input = emptyInput();
    input.holidays.push({ date: "2027-02-17", name: "Test Holiday" });
    addBrandProcess(input, "open365", { weekdays: ALL_DAYS, openOnHolidays: true });
    addBrandProcess(input, "holidaysOff", { weekdays: ALL_DAYS, openOnHolidays: false });
    addBrandProcess(input, "sunAndHolidaysOff", { weekdays: MON_TO_SAT, openOnHolidays: false });
    const ctx = buildContext(input);

    // Sunday 7 Feb
    expect(requiredStaff(ctx, "open365", "2027-02-07")).toBe(1);
    expect(requiredStaff(ctx, "holidaysOff", "2027-02-07")).toBe(1);
    expect(requiredStaff(ctx, "sunAndHolidaysOff", "2027-02-07")).toBe(0);
    // Holiday Wednesday 17 Feb
    expect(requiredStaff(ctx, "open365", "2027-02-17")).toBe(1);
    expect(requiredStaff(ctx, "holidaysOff", "2027-02-17")).toBe(0);
    expect(requiredStaff(ctx, "sunAndHolidaysOff", "2027-02-17")).toBe(0);
  });

  it("uses date overrides over weekday overrides over the normal minimum", () => {
    const input = emptyInput();
    addBrandProcess(input, "bp", { minStaff: 1 });
    input.overrides.push({ id: "o1", brandProcessId: "bp", date: null, weekday: 1, minStaff: 2 });
    input.overrides.push({ id: "o2", brandProcessId: "bp", date: "2027-02-08", weekday: null, minStaff: 3 });
    const ctx = buildContext(input);
    expect(requiredStaff(ctx, "bp", "2027-02-02")).toBe(1); // Tuesday
    expect(requiredStaff(ctx, "bp", "2027-02-01")).toBe(2); // Monday
    expect(requiredStaff(ctx, "bp", "2027-02-08")).toBe(3); // Monday with a date override
  });

  it("gives a weekly off only to weeks with 4+ days in the month", () => {
    const weeks = monthWeeks("2027-01"); // 1 Jan 2027 is a Friday
    expect(weeks[0].days).toEqual(["2027-01-01", "2027-01-02", "2027-01-03"]);
    expect(weeks[0].getsWeeklyOff).toBe(false);
    expect(weeks[1].getsWeeklyOff).toBe(true);
  });
});

describe("generateRoster", () => {
  it("sole agent on a 365-day process with no backup: keeps the weekly off and flags each gap", () => {
    const input = emptyInput();
    addEmployee(input, "riya");
    addEmployee(input, "spare"); // same pod, untrained
    addBrandProcess(input, "glowCS", { weekdays: ALL_DAYS });
    assign(input, "riya", "glowCS", "PRIMARY");

    const { entries, conflicts } = generateRoster(input);

    const offs = offDays(entries, "riya");
    expect(offs).toHaveLength(4); // one per week, never 7-day weeks
    const gaps = conflicts.filter((c) => c.type === "COVERAGE_GAP");
    expect(gaps.map((g) => g.date).sort()).toEqual(offs.sort());
    expect(gaps[0].severity).toBe("HARD");
    expect(gaps[0].message).toContain("single-resource");
    const kinds = gaps[0].suggestions.map((s) => s.kind);
    expect(kinds).toContain("TRAIN_BACKUP");
    expect(kinds).toContain("MANAGER_DECISION");
    // Moving Riya's off would only move the gap to another day, so it must not be suggested.
    expect(kinds).not.toContain("MOVE_WEEKLY_OFF");
    expect(conflicts.some((c) => c.type === "NO_WEEKLY_OFF")).toBe(false);
    expect(entryOf(entries, "riya", offs[0]).reason).toContain("Flagged for the manager");
  });

  it("sole agent with a backup: the backup covers the off day and there are no hard conflicts", () => {
    const input = emptyInput();
    addEmployee(input, "rohit");
    addEmployee(input, "ishita");
    addBrandProcess(input, "petCS", { weekdays: ALL_DAYS });
    addBrandProcess(input, "fitNDR", { weekdays: MON_TO_SAT, openOnHolidays: false });
    assign(input, "rohit", "petCS", "PRIMARY");
    assign(input, "ishita", "fitNDR", "PRIMARY");
    assign(input, "ishita", "petCS", "BACKUP");

    const { entries, conflicts } = generateRoster(input);

    expect(conflicts.filter((c) => c.severity === "HARD")).toEqual([]);
    for (const off of offDays(entries, "rohit")) {
      const cover = entryOf(entries, "ishita", off);
      expect(cover.status).toBe("WORK");
      expect(cover.tasks).toContainEqual({ brandProcessId: "petCS", isBackupCover: true });
      expect(cover.reason).toContain("as backup");
    }
    // Ishita's own process is closed on Sundays, so Sunday is her natural day off.
    expect(offDays(entries, "ishita").every((d) => new Date(d).getUTCDay() === 0)).toBe(true);
  });

  it("coverage beats preference: a preferred day off that would leave a gap is moved, with a reason", () => {
    const input = emptyInput();
    addEmployee(input, "rohit", { preferredOffDays: [0] });
    addEmployee(input, "ishita", { preferredOffDays: [0] });
    addBrandProcess(input, "petCS", { weekdays: ALL_DAYS });
    addBrandProcess(input, "fitNDR", { weekdays: MON_TO_SAT, openOnHolidays: false });
    assign(input, "rohit", "petCS", "PRIMARY");
    assign(input, "ishita", "fitNDR", "PRIMARY");
    assign(input, "ishita", "petCS", "BACKUP");

    const { entries, conflicts } = generateRoster(input);

    expect(conflicts.filter((c) => c.severity === "HARD")).toEqual([]);
    // Ishita is the harder one to schedule (sole agent on NDR, no backup), so she chooses first
    // and gets Sunday, when her own process is closed anyway.
    expect(offDays(entries, "ishita").every((d) => new Date(d).getUTCDay() === 0)).toBe(true);
    // Rohit cannot also be off on Sunday: PetPals CS would have nobody. His preference yields.
    const soft = conflicts.filter((c) => c.type === "PREFERENCE_OVERRIDDEN");
    expect(soft).toHaveLength(1);
    expect(soft[0].severity).toBe("SOFT");
    expect(soft[0].employeeIds).toEqual(["rohit"]);
    expect(soft[0].message).toContain("uncovered");
  });

  it("one of three absent on a shared process that needs 2: the other two cover", () => {
    const input = emptyInput();
    for (const id of ["meera", "farhan", "tanvi"]) addEmployee(input, id);
    addBrandProcess(input, "snapCS", { weekdays: ALL_DAYS, minStaff: 2 });
    for (const id of ["meera", "farhan", "tanvi"]) assign(input, id, "snapCS", "PRIMARY");
    addLeave(input, "l1", "meera", "2027-02-10", "2027-02-10");

    const { entries, conflicts } = generateRoster(input);

    expect(conflicts.filter((c) => c.severity === "HARD")).toEqual([]);
    expect(entryOf(entries, "meera", "2027-02-10").status).toBe("LEAVE");
    expect(entryOf(entries, "farhan", "2027-02-10").status).toBe("WORK");
    expect(entryOf(entries, "tanvi", "2027-02-10").status).toBe("WORK");
  });

  it("two of three absent on a process that needs 2: understaffed is flagged, not hidden", () => {
    const input = emptyInput();
    for (const id of ["meera", "farhan", "tanvi"]) addEmployee(input, id);
    addBrandProcess(input, "snapCS", { weekdays: ALL_DAYS, minStaff: 2 });
    for (const id of ["meera", "farhan", "tanvi"]) assign(input, id, "snapCS", "PRIMARY");
    addLeave(input, "l1", "meera", "2027-02-10", "2027-02-10");
    addLeave(input, "l2", "farhan", "2027-02-10", "2027-02-10", "SICK");

    const { conflicts } = generateRoster(input);

    const short = conflicts.find((c) => c.type === "UNDERSTAFFED" && c.date === "2027-02-10");
    expect(short?.severity).toBe("HARD");
    expect(short?.message).toContain("needs 2");
    expect(short?.message).toContain("has 1");
  });

  it("leave on a required day: the backup covers and the reason says why", () => {
    const input = emptyInput();
    addEmployee(input, "aman");
    addEmployee(input, "neha");
    addBrandProcess(input, "urbanCS", { weekdays: MON_TO_SAT });
    assign(input, "aman", "urbanCS", "PRIMARY");
    assign(input, "neha", "urbanCS", "BACKUP");
    addLeave(input, "l1", "aman", "2027-02-02", "2027-02-02");

    const { entries, conflicts } = generateRoster(input);

    expect(entryOf(entries, "aman", "2027-02-02").status).toBe("LEAVE");
    const neha = entryOf(entries, "neha", "2027-02-02");
    expect(neha.tasks).toContainEqual({ brandProcessId: "urbanCS", isBackupCover: true });
    expect(neha.reason).toContain("on leave");
    expect(conflicts.filter((c) => c.severity === "HARD")).toEqual([]);
  });

  it("holidays: closed process means a holiday; open process means work and a comp-off", () => {
    const input = emptyInput();
    input.holidays.push({ date: "2027-02-17", name: "Test Holiday" });
    addEmployee(input, "closedAgent");
    addEmployee(input, "openAgent");
    addEmployee(input, "openBackup");
    addBrandProcess(input, "closedBp", { weekdays: ALL_DAYS, openOnHolidays: false });
    addBrandProcess(input, "openBp", { weekdays: ALL_DAYS, openOnHolidays: true });
    assign(input, "closedAgent", "closedBp", "PRIMARY");
    assign(input, "openAgent", "openBp", "PRIMARY");
    assign(input, "openBackup", "openBp", "BACKUP");

    const { entries, conflicts } = generateRoster(input);

    expect(entryOf(entries, "closedAgent", "2027-02-17").status).toBe("HOLIDAY");
    // Somebody covers the open process on the holiday, and every holiday worker earns a comp-off.
    const workers = entries.filter((e) => e.date === "2027-02-17" && e.status === "WORK" && e.tasks.length > 0);
    expect(workers.length).toBeGreaterThan(0);
    for (const w of workers) {
      expect(conflicts.some((c) => c.type === "HOLIDAY_WORKED" && c.employeeIds[0] === w.employeeId)).toBe(true);
    }
    expect(conflicts.some((c) => c.type === "COVERAGE_GAP" && c.date === "2027-02-17")).toBe(false);
  });

  it("is deterministic: same input, same roster", () => {
    const input = emptyInput();
    for (const id of ["a", "b", "c"]) addEmployee(input, id);
    addBrandProcess(input, "x", { weekdays: ALL_DAYS });
    addBrandProcess(input, "y", { weekdays: MON_TO_SAT });
    assign(input, "a", "x", "PRIMARY");
    assign(input, "b", "y", "PRIMARY");
    assign(input, "c", "x", "BACKUP");
    assign(input, "c", "y", "BACKUP");
    expect(JSON.stringify(generateRoster(input))).toBe(JSON.stringify(generateRoster(input)));
  });
});

describe("manual edits and validation", () => {
  it("flags overload and covering an untrained process", () => {
    const input = emptyInput();
    addEmployee(input, "nikhil", { maxDailyLoad: 2 });
    addBrandProcess(input, "p1", { weekdays: MON_TO_SAT });
    addBrandProcess(input, "p2", { weekdays: MON_TO_SAT });
    addBrandProcess(input, "p3", { weekdays: MON_TO_SAT });
    assign(input, "nikhil", "p1", "PRIMARY");
    assign(input, "nikhil", "p2", "PRIMARY");

    const generated = generateRoster(input);
    const edited = editEntry(input, generated.entries, {
      employeeId: "nikhil",
      date: "2027-02-02",
      status: "WORK",
      tasks: [
        { brandProcessId: "p1", isBackupCover: false },
        { brandProcessId: "p2", isBackupCover: false },
        { brandProcessId: "p3", isBackupCover: true },
      ],
    });

    expect(entryOf(edited.entries, "nikhil", "2027-02-02").locked).toBe(true);
    expect(edited.conflicts.some((c) => c.type === "OVERLOAD" && c.date === "2027-02-02")).toBe(true);
    expect(edited.conflicts.some((c) => c.type === "NOT_TRAINED" && c.date === "2027-02-02")).toBe(true);
  });

  it("flags a week with no rest day after a manual edit", () => {
    const input = emptyInput();
    addEmployee(input, "a");
    addBrandProcess(input, "x", { weekdays: MON_TO_SAT });
    assign(input, "a", "x", "PRIMARY");
    const generated = generateRoster(input);
    const firstOff = offDays(generated.entries, "a")[0];

    const edited = editEntry(input, generated.entries, { employeeId: "a", date: firstOff, status: "WORK" });
    expect(edited.conflicts.some((c) => c.type === "NO_WEEKLY_OFF" && c.severity === "HARD")).toBe(true);
  });

  it("one-click fix: assigning a suggested backup clears the gap", () => {
    const input = emptyInput();
    addEmployee(input, "aman");
    addEmployee(input, "neha");
    addBrandProcess(input, "urbanCS", { weekdays: MON_TO_SAT });
    addBrandProcess(input, "other", { weekdays: MON_TO_SAT });
    assign(input, "aman", "urbanCS", "PRIMARY");
    assign(input, "neha", "other", "PRIMARY");
    assign(input, "neha", "urbanCS", "BACKUP");
    const generated = generateRoster(input);

    // Manager removes Neha's backup task on Aman's leave day... simulate by marking Aman off manually
    const edited = editEntry(input, generated.entries, { employeeId: "aman", date: "2027-02-03", status: "LEAVE" });
    const nehaDay = entryOf(edited.entries, "neha", "2027-02-03");
    // Neha was not re-assigned automatically (manual edits never move other people)...
    expect(nehaDay.tasks.some((t) => t.brandProcessId === "urbanCS")).toBe(false);
    const gap = edited.conflicts.find((c) => c.type === "COVERAGE_GAP" && c.date === "2027-02-03");
    const fix = gap?.suggestions.find((s) => s.kind === "ASSIGN_BACKUP");
    expect(fix?.employeeId).toBe("neha");

    // ...but the suggestion fixes it in one click.
    const fixed = applySuggestion(input, edited.entries, fix!);
    expect(fixed.conflicts.some((c) => c.type === "COVERAGE_GAP" && c.date === "2027-02-03")).toBe(false);
  });
});

describe("handling changes (what-if and repair)", () => {
  it("new leave for a sole agent: shows the new gap and a cross-training suggestion; other weeks untouched", () => {
    const oldInput = emptyInput();
    addEmployee(oldInput, "ananya");
    addEmployee(oldInput, "spare");
    addBrandProcess(oldInput, "sproutCS", { weekdays: MON_TO_SAT, openOnHolidays: false });
    assign(oldInput, "ananya", "sproutCS", "PRIMARY");
    const { entries } = generateRoster(oldInput);

    const newInput = copyInput(oldInput);
    addLeave(newInput, "l1", "ananya", "2027-02-09", "2027-02-09");
    const preview = previewChange(oldInput, newInput, entries);

    const gap = preview.newConflicts.find((c) => c.type === "COVERAGE_GAP");
    expect(gap?.date).toBe("2027-02-09");
    expect(gap?.suggestions.some((s) => s.kind === "TRAIN_BACKUP" && s.employeeId === "spare")).toBe(true);
    expect(preview.changedEntries.map((c) => `${c.after.employeeId}|${c.after.date}|${c.after.status}`)).toContain(
      "ananya|2027-02-09|LEAVE",
    );
    // Only the affected week may change.
    for (const change of preview.changedEntries) {
      expect(change.after.date >= "2027-02-08" && change.after.date <= "2027-02-14").toBe(true);
    }
  });

  it("new leave where the backup is on weekly off that day: repair moves the backup's off to cover", () => {
    const oldInput = emptyInput();
    addEmployee(oldInput, "aman");
    addEmployee(oldInput, "neha", { preferredOffDays: [3] }); // prefers Wednesday
    addEmployee(oldInput, "ravi");
    addBrandProcess(oldInput, "urbanCS", { weekdays: MON_TO_SAT, openOnHolidays: false });
    addBrandProcess(oldInput, "brewCS", { weekdays: ALL_DAYS });
    assign(oldInput, "aman", "urbanCS", "PRIMARY");
    assign(oldInput, "neha", "brewCS", "PRIMARY");
    assign(oldInput, "neha", "urbanCS", "BACKUP");
    assign(oldInput, "ravi", "brewCS", "BACKUP");
    const { entries } = generateRoster(oldInput);
    expect(entryOf(entries, "neha", "2027-02-03").status).toBe("WEEKLY_OFF"); // Wednesday

    const newInput = copyInput(oldInput);
    addLeave(newInput, "l1", "aman", "2027-02-03", "2027-02-03");
    const preview = previewChange(oldInput, newInput, entries);

    expect(preview.after.filter((c) => c.severity === "HARD")).toEqual([]);
    const neha = entryOf(preview.entries, "neha", "2027-02-03");
    expect(neha.status).toBe("WORK");
    expect(neha.tasks).toContainEqual({ brandProcessId: "urbanCS", isBackupCover: true });
    const newOff = offDays(preview.entries, "neha").find((d) => d >= "2027-02-01" && d <= "2027-02-07");
    expect(newOff).toBeDefined();
    expect(entryOf(preview.entries, "neha", newOff!).reason).toContain("moved");
  });

  it("repair keeps manual (locked) edits", () => {
    const input = emptyInput();
    addEmployee(input, "a");
    addEmployee(input, "b");
    addBrandProcess(input, "x", { weekdays: MON_TO_SAT });
    assign(input, "a", "x", "PRIMARY");
    assign(input, "b", "x", "BACKUP");
    const generated = generateRoster(input);
    const edited = editEntry(input, generated.entries, { employeeId: "b", date: "2027-02-04", status: "WEEKLY_OFF" });

    const newInput = copyInput(input);
    addLeave(newInput, "l1", "a", "2027-02-02", "2027-02-02");
    const preview = previewChange(input, newInput, edited.entries);

    const locked = entryOf(preview.entries, "b", "2027-02-04");
    expect(locked.status).toBe("WEEKLY_OFF");
    expect(locked.locked).toBe(true);
  });
});

describe("risk report", () => {
  it("rates single points of failure HIGH, thin 7-day cover MEDIUM, and depth LOW", () => {
    const input = emptyInput();
    for (const id of ["a", "b", "c", "d"]) addEmployee(input, id);
    addBrandProcess(input, "solo", { weekdays: ALL_DAYS });
    addBrandProcess(input, "thin", { weekdays: ALL_DAYS });
    addBrandProcess(input, "deep", { weekdays: MON_TO_SAT });
    assign(input, "a", "solo", "PRIMARY");
    assign(input, "b", "thin", "PRIMARY");
    assign(input, "c", "thin", "BACKUP");
    assign(input, "c", "deep", "PRIMARY");
    assign(input, "b", "deep", "BACKUP");
    assign(input, "d", "deep", "BACKUP");

    const risk = analyzeRisk(input);
    const byId = Object.fromEntries(risk.map((r) => [r.brandProcessId, r]));
    expect(byId.solo.level).toBe("HIGH");
    expect(byId.solo.crossTrainIds.length).toBeGreaterThan(0);
    expect(byId.thin.level).toBe("MEDIUM");
    expect(byId.deep.level).toBe("LOW");
    expect(risk[0].level).toBe("HIGH"); // sorted most risky first
  });
});

describe("people risk", () => {
  it("lists who would leave brand-processes short, across brands, worst first", () => {
    const input = emptyInput();
    for (const id of ["ananya", "backup", "other"]) addEmployee(input, id);
    addBrandProcess(input, "sprout", { brand: "LittleSprout" });
    addBrandProcess(input, "aura", { brand: "AuraJewels" });
    addBrandProcess(input, "covered", { brand: "FitFuel" });
    assign(input, "ananya", "sprout", "PRIMARY"); // sole person on two brands
    assign(input, "ananya", "aura", "PRIMARY");
    assign(input, "other", "covered", "PRIMARY"); // has a backup, so nothing breaks
    assign(input, "backup", "covered", "BACKUP");

    const impact = employeeImpact(input);
    expect(impact.length).toBe(1);
    expect(impact[0].employeeId).toBe("ananya");
    expect(impact[0].breaksBpIds.sort()).toEqual(["aura", "sprout"]);
    expect(impact[0].brandCount).toBe(2);
  });
});

describe("coverage summary", () => {
  it("counts needed vs covered slots and the short days", () => {
    const input = emptyInput();
    addEmployee(input, "solo");
    addBrandProcess(input, "glow", { weekdays: ALL_DAYS, openOnHolidays: true });
    assign(input, "solo", "glow", "PRIMARY");
    const { entries } = generateRoster(input);
    const summary = coverageSummary(input, entries);

    // February 2027 has 28 days, all required. The sole agent gets 4 weekly offs (no backup).
    expect(summary.requiredSlots).toBe(28);
    expect(summary.filledSlots).toBe(24);
    expect(summary.shortDays).toBe(4);
    const offDay = offDays(entries, "solo")[0];
    expect(summary.rows[0].days[offDay]).toEqual({ needed: 1, covered: 0, employeeIds: [] });
  });
});

describe("fairness report", () => {
  it("shares Sunday offs around a team and counts what each person did", () => {
    // Four people who all can cover one 7-day process that needs 1: the Sunday-fairness cost
    // should spread Sunday offs instead of giving them all to the same person.
    const input = emptyInput();
    for (const id of ["a", "b", "c", "d"]) {
      addEmployee(input, id, { preferredOffDays: [0] }); // everyone prefers Sunday
      assign(input, id, "shared", "PRIMARY");
    }
    addBrandProcess(input, "shared", { weekdays: ALL_DAYS, minStaff: 1 });
    const { entries } = generateRoster(input);
    const report = fairnessReport(input, entries);

    expect(report.rows.length).toBe(4);
    for (const row of report.rows) {
      expect(row.weeklyOffs).toBe(4); // February 2027: 4 full weeks
      expect(row.workingDays).toBe(24);
      expect(row.preferredHonoured).toBe(row.sundayOffs);
    }
    // Everyone prefers Sunday and the process needs only 1, so all can have Sundays off,
    // and nobody is far from the average.
    expect(report.maxSundayOffs - report.minSundayOffs).toBeLessThanOrEqual(1);
  });
});

describe("cross-month continuity", () => {
  // May 2027 starts on a Saturday, so its first week is Mon 26 Apr - Sun 2 May.
  // Only Sat 1 and Sun 2 belong to May; the 4-day rule says April gives that week's off.
  function aprilEnd(employeeId: string, offDate: string | null): RosterEntry[] {
    const entries: RosterEntry[] = [];
    for (const date of ["2027-04-26", "2027-04-27", "2027-04-28", "2027-04-29", "2027-04-30"]) {
      const status = date === offDate ? "WEEKLY_OFF" : "WORK";
      entries.push({ employeeId, date, status, reason: "April roster", locked: false, tasks: [] });
    }
    return entries;
  }

  function mayTeam() {
    const input = emptyInput("2027-05");
    addEmployee(input, "asha");
    addEmployee(input, "ben");
    addBrandProcess(input, "bp", { weekdays: ALL_DAYS });
    assign(input, "asha", "bp", "PRIMARY");
    assign(input, "ben", "bp", "PRIMARY");
    return input;
  }

  const MAY_SPLIT_DAYS = ["2027-05-01", "2027-05-02"];

  it("previous month already gave the split week's off: no extra off in May's 2 days", () => {
    const input = mayTeam();
    input.previousEntries = [...aprilEnd("asha", "2027-04-28"), ...aprilEnd("ben", "2027-04-29")];
    const { entries, conflicts } = generateRoster(input);
    for (const id of ["asha", "ben"]) {
      expect(offDays(entries, id).some((d) => MAY_SPLIT_DAYS.includes(d))).toBe(false);
    }
    expect(conflicts.some((c) => c.type === "NO_WEEKLY_OFF")).toBe(false);
  });

  it("previous month gave no off in the split week: May gives one even though only 2 days are May's", () => {
    const input = mayTeam();
    input.previousEntries = [...aprilEnd("asha", null), ...aprilEnd("ben", "2027-04-29")];
    const { entries, conflicts } = generateRoster(input);
    const ashaSplitOffs = offDays(entries, "asha").filter((d) => MAY_SPLIT_DAYS.includes(d));
    expect(ashaSplitOffs).toHaveLength(1);
    expect(entryOf(entries, "asha", ashaSplitOffs[0]).reason).toContain("Last month's roster gave no weekly off");
    expect(offDays(entries, "ben").some((d) => MAY_SPLIT_DAYS.includes(d))).toBe(false);
    expect(conflicts.some((c) => c.type === "NO_WEEKLY_OFF")).toBe(false);
  });

  it("validator flags a split week with no rest day across both months", () => {
    const input = mayTeam();
    input.previousEntries = [...aprilEnd("asha", null), ...aprilEnd("ben", "2027-04-29")];
    const { entries } = generateRoster(input);
    const offDate = offDays(entries, "asha").filter((d) => MAY_SPLIT_DAYS.includes(d))[0];
    const result = editEntry(input, entries, { employeeId: "asha", date: offDate, status: "WORK" });
    const missing = result.conflicts.find((c) => c.id === "NO_WEEKLY_OFF|asha|2027-04-26");
    expect(missing).toBeDefined();
    expect(missing?.severity).toBe("HARD");
  });

  it("no saved previous month: falls back to the 4-day rule", () => {
    const { entries, conflicts } = generateRoster(mayTeam());
    expect(offDays(entries, "asha").some((d) => MAY_SPLIT_DAYS.includes(d))).toBe(false);
    expect(conflicts.some((c) => c.type === "NO_WEEKLY_OFF")).toBe(false);
  });

  it("re-planning the previous month repairs this month's split week", () => {
    const before = mayTeam();
    before.previousEntries = [...aprilEnd("asha", "2027-04-28"), ...aprilEnd("ben", "2027-04-29")];
    const { entries } = generateRoster(before);

    // April is re-planned and Asha's off there disappears.
    const after = copyInput(before);
    after.previousEntries = [...aprilEnd("asha", null), ...aprilEnd("ben", "2027-04-29")];
    const preview = previewChange(before, after, entries);

    expect(offDays(preview.entries, "asha").filter((d) => MAY_SPLIT_DAYS.includes(d))).toHaveLength(1);
    expect(preview.after.some((c) => c.type === "NO_WEEKLY_OFF")).toBe(false);
    // Only the first week moved.
    for (const change of preview.changedEntries) expect(MAY_SPLIT_DAYS).toContain(change.after.date);
  });

  it("reminds about a comp-off earned last month and not yet taken", () => {
    const input = mayTeam();
    input.holidays.push({ date: "2027-04-14", name: "Test Holiday" });
    const worked = (id: string): RosterEntry => ({
      employeeId: id,
      date: "2027-04-14",
      status: "WORK",
      reason: "Works on Test Holiday",
      locked: false,
      tasks: [{ brandProcessId: "bp", isBackupCover: false }],
    });
    input.previousEntries = [
      worked("asha"),
      worked("ben"),
      { employeeId: "ben", date: "2027-04-20", status: "COMP_OFF", reason: "Comp-off", locked: false, tasks: [] },
    ];
    const { conflicts } = generateRoster(input);
    const carried = conflicts.filter((c) => c.type === "COMP_OFF_CARRIED");
    expect(carried).toHaveLength(1);
    expect(carried[0].employeeIds).toEqual(["asha"]);
    expect(carried[0].severity).toBe("INFO");
    expect(carried[0].message).toContain("valid until Fri 14 May");
  });
});

describe("max working days in a row", () => {
  function maxStreak(entries: RosterEntry[], employeeId: string): number {
    let best = 0;
    let run = 0;
    for (const e of entries.filter((x) => x.employeeId === employeeId)) {
      run = e.status === "WORK" ? run + 1 : 0;
      if (run > best) best = run;
    }
    return best;
  }

  it("flags Monday off then Sunday off the next week (12 days in a row)", () => {
    const input = emptyInput(); // February 2027 starts on a Monday
    addEmployee(input, "solo");
    addBrandProcess(input, "bp", { weekdays: ALL_DAYS });
    assign(input, "solo", "bp", "PRIMARY");
    const offs = ["2027-02-01", "2027-02-14", "2027-02-21", "2027-02-28"];
    const entries: RosterEntry[] = [];
    for (let day = 1; day <= 28; day++) {
      const date = `2027-02-${String(day).padStart(2, "0")}`;
      const off = offs.includes(date);
      entries.push({
        employeeId: "solo",
        date,
        status: off ? "WEEKLY_OFF" : "WORK",
        reason: "test",
        locked: false,
        tasks: off ? [] : [{ brandProcessId: "bp", isBackupCover: false }],
      });
    }
    const streak = validateRoster(input, entries).find((c) => c.type === "TOO_MANY_DAYS_IN_A_ROW");
    expect(streak?.severity).toBe("HARD");
    expect(streak?.message).toContain("12 days in a row");
    expect(streak?.date).toBe("2027-02-12"); // the 11th working day, the first one over the limit of 10
  });

  it("the generator keeps every run within the limit, even a strict one", () => {
    // Four Sunday-preferrers on one process that needs 1, with a strict limit of 6.
    const input = emptyInput();
    input.rules.maxConsecutiveWorkDays = 6;
    for (const id of ["a", "b", "c", "d"]) {
      addEmployee(input, id, { preferredOffDays: [0] });
      assign(input, id, "shared", "PRIMARY");
    }
    addBrandProcess(input, "shared", { weekdays: ALL_DAYS, minStaff: 1 });
    const { entries, conflicts } = generateRoster(input);
    expect(conflicts.some((c) => c.type === "TOO_MANY_DAYS_IN_A_ROW")).toBe(false);
    for (const id of ["a", "b", "c", "d"]) expect(maxStreak(entries, id)).toBeLessThanOrEqual(6);
  });

  it("counts a run that started last month", () => {
    // Asha worked 21-30 April (10 days, off on the 20th). May 2027 starts on a Saturday.
    const input = emptyInput("2027-05");
    addEmployee(input, "asha");
    addEmployee(input, "ben");
    addBrandProcess(input, "bp", { weekdays: ALL_DAYS });
    assign(input, "asha", "bp", "PRIMARY");
    assign(input, "ben", "bp", "PRIMARY");
    const april: RosterEntry[] = [];
    for (let day = 20; day <= 30; day++) {
      april.push({ employeeId: "asha", date: `2027-04-${day}`, status: day === 20 ? "WEEKLY_OFF" : "WORK", reason: "April", locked: false, tasks: [] });
      april.push({ employeeId: "ben", date: `2027-04-${day}`, status: day === 28 ? "WEEKLY_OFF" : "WORK", reason: "April", locked: false, tasks: [] });
    }
    input.previousEntries = april;

    // A Sunday 2 May off would be the 12th day; the limit of 10 makes Saturday 1 May the off.
    const { entries } = generateRoster(input);
    expect(entryOf(entries, "asha", "2027-05-01").status).toBe("WEEKLY_OFF");

    // If the manager makes her work on 1 May, the validator reports the run that began in April.
    const edited = editEntry(input, entries, { employeeId: "asha", date: "2027-05-01", status: "WORK" });
    const streak = edited.conflicts.find((c) => c.type === "TOO_MANY_DAYS_IN_A_ROW");
    expect(streak?.id).toBe("TOO_MANY_DAYS_IN_A_ROW|asha|2027-04-21");
    expect(streak?.date).toBe("2027-05-01");
  });
});
