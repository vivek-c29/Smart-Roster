// Dev check: fairness numbers for a month, computed by the engine on the real DB data (read-only).
// Usage: npx tsx scripts/fairness-check.ts 2027-01
import "dotenv/config";
import { loadEngineInput } from "../src/lib/load";
import { fairnessReport, generateRoster } from "../src/lib/engine";

async function main(): Promise<void> {
  const month = process.argv[2] ?? "2027-01";
  const input = await loadEngineInput(month);
  const { entries, conflicts } = generateRoster(input);
  const report = fairnessReport(input, entries);
  const count = (s: string) => conflicts.filter((c) => c.severity === s).length;
  let backups = 0;
  for (const e of entries) if (e.tasks.some((t) => t.isBackupCover)) backups++;
  console.log(`HARD ${count("HARD")} | SOFT ${count("SOFT")} | backup-days ${backups}`);
  console.log(`Sunday seekers: avg ${report.averageSundayOffs}, range ${report.minSundayOffs}-${report.maxSundayOffs}`);
  const zero = report.rows.filter((r) => r.wantsSundays && r.sundayOffs === 0).map((r) => r.employeeId.slice(-4));
  console.log(`Sunday seekers with 0 Sundays: ${zero.length}`);
  let pref = 0;
  let prefTotal = 0;
  for (const r of report.rows) if (r.hasPreference) { pref += r.preferredHonoured; prefTotal += r.weeklyOffs; }
  console.log(`Preferred honoured: ${pref}/${prefTotal}`);
  process.exit(0);
}
main();
