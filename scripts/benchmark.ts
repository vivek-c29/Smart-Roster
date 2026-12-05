// Dev check: how fast is the engine for bigger companies? No database, made-up data only.
// Usage: npx tsx scripts/benchmark.ts            (32, 100, 200 and 400 employees)
//        npx tsx scripts/benchmark.ts 64 128     (custom sizes)
// The "fingerprint" is a short hash of the full output (entries, reasons, conflicts). If a pure
// speed refactor changes it, the refactor changed behaviour.
import { createHash } from "node:crypto";
import { generateRoster, previewChange, validateRoster } from "../src/lib/engine";
import type { EngineInput } from "../src/lib/engine";
import { syntheticCompany } from "../src/lib/engine/__tests__/synthetic";

function seconds(ms: number): string {
  return `${(ms / 1000).toFixed(2)} s`;
}

function main(): void {
  const args = process.argv.slice(2).map(Number).filter((n) => n > 0);
  const sizes = args.length > 0 ? args : [32, 100, 200, 400];

  // Warm-up run so the first row is not slowed by JIT start-up.
  generateRoster(syntheticCompany(16));

  console.log("| Employees | Brand-processes | Generate + validate | Validate alone | What-if (one sick day) | Days changed | HARD | Fingerprint |");
  console.log("|---|---|---|---|---|---|---|---|");
  for (const size of sizes) {
    const input = syntheticCompany(size);

    let started = Date.now();
    const result = generateRoster(input);
    const generateMs = Date.now() - started;

    started = Date.now();
    validateRoster(input, result.entries);
    const validateMs = Date.now() - started;

    // What-if: the 3rd person (a sole primary with a backup) is sick on 13 Jan.
    const sick: EngineInput = JSON.parse(JSON.stringify(input));
    sick.leaves.push({ id: "bench-sick", employeeId: input.employees[2].id, startDate: "2027-01-13", endDate: "2027-01-13", type: "SICK", status: "APPROVED" });
    started = Date.now();
    const preview = previewChange(input, sick, result.entries);
    const whatIfMs = Date.now() - started;

    const hard = result.conflicts.filter((c) => c.severity === "HARD").length;
    const fingerprint = createHash("sha256").update(JSON.stringify(result)).digest("hex").slice(0, 12);
    console.log(
      `| ${size} | ${input.brandProcesses.length} | ${seconds(generateMs)} | ${seconds(validateMs)} | ${seconds(whatIfMs)} | ${preview.changedEntries.length} | ${hard} | ${fingerprint} |`,
    );
  }
}

main();
