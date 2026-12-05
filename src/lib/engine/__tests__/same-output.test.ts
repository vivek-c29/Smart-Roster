// Safety net for speed refactors (Phase 4b H1): the engine's output must stay EXACTLY the same.
// Each check hashes the full output (every entry, reason and conflict) of a made-up company.
// If a pure speed change breaks one of these, it changed behaviour.
// If a change is MEANT to change behaviour (e.g. a new rule), update the expected hashes on purpose
// and say so in the commit message.
// History: hashes last updated for Phase 4b H2 (max days in a row + "closest day before the
// preferred day"). The H1 speed refactor before that left all three unchanged.
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { generateRoster, previewChange, type EngineInput } from "../index";
import { syntheticCompany } from "./synthetic";

function hashOf(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 16);
}

describe("same output (speed refactor safety net)", () => {
  it("generate + validate a 64-person company", () => {
    const result = generateRoster(syntheticCompany(64));
    expect(hashOf(result)).toBe("89c5d3b52298b637");
  });

  it("what-if: one sick day", () => {
    const input = syntheticCompany(64);
    const result = generateRoster(input);
    const sick: EngineInput = JSON.parse(JSON.stringify(input));
    sick.leaves.push({ id: "sick", employeeId: input.employees[2].id, startDate: "2027-01-13", endDate: "2027-01-13", type: "SICK", status: "APPROVED" });
    expect(hashOf(previewChange(input, sick, result.entries))).toBe("a667101f56b4f4f4");
  });

  it("next month with last month's roster (split week + carried comp-offs)", () => {
    // April 2027 ends on a Friday, so May's first week is split. 14 Apr is a holiday worked by some.
    const april = syntheticCompany(64, "2027-04");
    april.holidays.push({ date: "2027-04-14", name: "Test Holiday" });
    const aprilResult = generateRoster(april);

    const may = syntheticCompany(64, "2027-05");
    may.holidays.push({ date: "2027-04-14", name: "Test Holiday" });
    // A manager turned 5 people's last April weekly off into a working day, so May must give them one.
    const aprilEntries = aprilResult.entries.map((e) => ({ ...e }));
    for (const employee of april.employees.slice(0, 5)) {
      for (const entry of aprilEntries) {
        if (entry.employeeId === employee.id && entry.date >= "2027-04-26" && entry.status === "WEEKLY_OFF") entry.status = "WORK";
      }
    }
    may.previousEntries = aprilEntries;
    expect(hashOf(generateRoster(may))).toBe("7723fc44dbc968a4");
  });
});
