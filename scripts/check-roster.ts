// Dev check: run the engine on the real database for one month and print a summary.
// Usage: npx tsx scripts/check-roster.ts 2027-01
//        npx tsx scripts/check-roster.ts 2027-01 --whatif A05 2027-01-13   (leave for employee A05)
import "dotenv/config";
import { loadEngineInput } from "../src/lib/load";
import { analyzeRisk, generateRoster, previewChange } from "../src/lib/engine";
import type { EngineInput } from "../src/lib/engine";
import { buildContext, bpLabel, employeeName } from "../src/lib/engine/context";
import { prisma } from "../src/lib/db";

async function main(): Promise<void> {
  const month = process.argv[2] ?? "2027-01";
  const input = await loadEngineInput(month);
  const started = Date.now();
  const { entries, conflicts } = generateRoster(input);
  const ms = Date.now() - started;
  const ctx = buildContext(input);

  const whatIfIndex = process.argv.indexOf("--whatif");
  if (whatIfIndex > 0) {
    const code = process.argv[whatIfIndex + 1];
    const date = process.argv[whatIfIndex + 2];
    const employee = input.employees.find((e) => e.code === code)!;
    const newInput: EngineInput = JSON.parse(JSON.stringify(input));
    newInput.leaves.push({
      id: "whatif",
      employeeId: employee.id,
      startDate: date,
      endDate: date,
      type: "SICK",
      status: "APPROVED",
    });
    const preview = previewChange(input, newInput, entries);
    console.log(`\nWHAT-IF: ${employee.name} is sick on ${date}`);
    console.log("Changed days:");
    for (const c of preview.changedEntries) {
      console.log(`- ${employeeName(ctx, c.after.employeeId)} ${c.after.date}: ${c.before.status} -> ${c.after.status}. ${c.after.reason}`);
    }
    console.log("New conflicts:");
    for (const c of preview.newConflicts) console.log(`- [${c.severity}] ${c.message}`);
    console.log("Resolved conflicts:");
    for (const c of preview.resolvedConflicts) console.log(`- [${c.severity}] ${c.message}`);
    return;
  }

  const count =(status: string) => entries.filter((e) => e.status === status).length;
  console.log(`\nRoster ${month}: ${entries.length} entries in ${ms} ms`);
  console.log(
    `WORK ${count("WORK")} | WEEKLY_OFF ${count("WEEKLY_OFF")} | LEAVE ${count("LEAVE")} | ` +
      `HOLIDAY ${count("HOLIDAY")} | COMP_OFF ${count("COMP_OFF")}`,
  );
  const backupTasks = entries.flatMap((e) => e.tasks).filter((t) => t.isBackupCover).length;
  console.log(`Backup covers: ${backupTasks}`);

  const byType: Record<string, number> = {};
  for (const c of conflicts) byType[`${c.severity} ${c.type}`] = (byType[`${c.severity} ${c.type}`] ?? 0) + 1;
  console.log("\nConflicts by type:", byType);

  console.log("\nHARD conflicts:");
  for (const c of conflicts.filter((c) => c.severity === "HARD")) {
    console.log(`- ${c.message}`);
    console.log(`    fixes: ${c.suggestions.map((s) => s.text).join(" | ")}`);
  }
  console.log("\nSOFT conflicts:");
  for (const c of conflicts.filter((c) => c.severity === "SOFT")) console.log(`- ${c.message}`);
  console.log("\nINFO (first 6):");
  for (const c of conflicts.filter((c) => c.severity === "INFO").slice(0, 6)) console.log(`- ${c.message}`);

  console.log("\nRisk report (HIGH/MEDIUM):");
  for (const r of analyzeRisk(input).filter((r) => r.level !== "LOW")) {
    const train = r.crossTrainIds.map((id) => employeeName(ctx, id)).join(", ");
    console.log(`- [${r.level}] ${bpLabel(ctx, r.brandProcessId)}: ${r.reason} Train: ${train}`);
  }

  console.log("\nSample reasons:");
  for (const code of ["A02", "A05", "A08", "B04", "C03"]) {
    const emp = input.employees.find((e) => e.code === code)!;
    const sample = entries.filter((e) => e.employeeId === emp.id && e.date >= "2027-01-04" && e.date <= "2027-01-12");
    for (const e of sample.filter((s) => s.status !== "WORK" || s.tasks.some((t) => t.isBackupCover)).slice(0, 3)) {
      console.log(`- ${emp.name} ${e.date} ${e.status}: ${e.reason}`);
    }
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
