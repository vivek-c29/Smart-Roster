// Dev check: run the engine on the real database and write a visual HTML preview
// (roster grid, coverage table, conflicts, risk). Hover a cell to see the reason.
// Usage: npx tsx scripts/preview-roster.ts 2027-01
// Output: out/roster-preview.html (the out/ folder is gitignored)
import "dotenv/config";
import { mkdirSync, writeFileSync } from "node:fs";
import { loadEngineInput } from "../src/lib/load";
import { analyzeRisk, generateRoster } from "../src/lib/engine";
import { buildContext, bpLabel, employeeName, planFromEntries, planKey } from "../src/lib/engine/context";
import { requiredStaff } from "../src/lib/engine/calendar";
import { formatDay, monthDates, weekdayOf } from "../src/lib/engine/dates";
import { prisma } from "../src/lib/db";

const STATUS_STYLE: Record<string, { label: string; color: string }> = {
  WORK: { label: "", color: "#ffffff" },
  WEEKLY_OFF: { label: "OFF", color: "#dbeafe" },
  LEAVE: { label: "LV", color: "#fde68a" },
  HOLIDAY: { label: "HOL", color: "#e9d5ff" },
  COMP_OFF: { label: "CO", color: "#bbf7d0" },
};

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

async function main(): Promise<void> {
  const month = process.argv[2] ?? "2027-01";
  const input = await loadEngineInput(month);
  const { entries, conflicts } = generateRoster(input);
  const ctx = buildContext(input);
  const plan = planFromEntries(entries);
  const dates = monthDates(month);

  const dayHeader = dates
    .map((d) => {
      const isSunday = weekdayOf(d) === 0;
      const holiday = ctx.holidayNameByDate[d];
      const style = holiday ? "background:#e9d5ff" : isSunday ? "background:#f1f5f9" : "";
      return `<th style="${style}" title="${holiday ?? ""}">${formatDay(d).replace(" ", "<br>")}</th>`;
    })
    .join("");

  // ---------- Roster grid: employees x days, grouped by pod ----------
  let rosterRows = "";
  for (const pod of input.pods) {
    rosterRows += `<tr><td colspan="${dates.length + 1}" class="pod">${escapeHtml(pod.name)}</td></tr>`;
    for (const employee of ctx.employees.filter((e) => e.podId === pod.id)) {
      let cells = "";
      for (const date of dates) {
        const entry = plan[planKey(employee.id, date)];
        const style = STATUS_STYLE[entry.status];
        let label = style.label;
        if (entry.status === "WORK") {
          // Show the process code; add a short brand prefix when one person does the same
          // process for two brands that day (e.g. "Aura·CS Litt·CS").
          const codes = entry.tasks.map((t) => ctx.processById[ctx.brandProcessById[t.brandProcessId].processId].code);
          const hasDuplicate = new Set(codes).size < codes.length;
          label = entry.tasks
            .map((t, i) => {
              const brandName = ctx.brandById[ctx.brandProcessById[t.brandProcessId].brandId].name;
              const text = hasDuplicate ? `${brandName.slice(0, 4)}·${codes[i]}` : codes[i];
              return t.isBackupCover ? `<b class="backup">${text}*</b>` : text;
            })
            .join(" ");
          if (label === "") label = "·";
        }
        const tooltip = escapeHtml(
          `${employee.name}, ${formatDay(date)}: ${entry.reason}` +
            (entry.tasks.length ? `\nTasks: ${entry.tasks.map((t) => bpLabel(ctx, t.brandProcessId)).join(", ")}` : ""),
        );
        cells += `<td style="background:${style.color}" title="${tooltip}">${label}</td>`;
      }
      const lead = employee.isPodLead ? " (lead)" : "";
      rosterRows += `<tr><th class="name">${employee.code} ${escapeHtml(employee.name)}${lead}</th>${cells}</tr>`;
    }
  }

  // ---------- Coverage grid: brand-process x days ----------
  let coverageRows = "";
  for (const bp of ctx.activeBrandProcesses.slice().sort((a, b) => bpLabel(ctx, a.id).localeCompare(bpLabel(ctx, b.id)))) {
    let cells = "";
    for (const date of dates) {
      const needed = requiredStaff(ctx, bp.id, date);
      if (needed === 0) {
        cells += `<td style="background:#f3f4f6;color:#9ca3af" title="Closed">–</td>`;
        continue;
      }
      const who = entries.filter((e) => e.date === date && e.status === "WORK" && e.tasks.some((t) => t.brandProcessId === bp.id));
      const ok = who.length >= needed;
      const names = who.map((e) => employeeName(ctx, e.employeeId)).join(", ") || "nobody";
      cells += `<td style="background:${ok ? "#dcfce7" : "#fecaca"}" title="${escapeHtml(`Needs ${needed}: ${names}`)}">${who.length}/${needed}</td>`;
    }
    coverageRows += `<tr><th class="name">${escapeHtml(bpLabel(ctx, bp.id))}</th>${cells}</tr>`;
  }

  // ---------- Conflicts and risk ----------
  const conflictItems = conflicts
    .map((c) => {
      const fixes = c.suggestions.length
        ? `<ul>${c.suggestions.map((s) => `<li><i>${s.kind}</i>: ${escapeHtml(s.text)}</li>`).join("")}</ul>`
        : "";
      return `<li class="${c.severity}"><b>[${c.severity}] ${c.type}</b> ${escapeHtml(c.message)}${fixes}</li>`;
    })
    .join("");
  const riskItems = analyzeRisk(input)
    .filter((r) => r.level !== "LOW")
    .map((r) => {
      const train = r.crossTrainIds.map((id) => employeeName(ctx, id)).join(", ");
      return `<li class="${r.level === "HIGH" ? "HARD" : "SOFT"}"><b>[${r.level}] ${escapeHtml(bpLabel(ctx, r.brandProcessId))}</b> ${escapeHtml(r.reason)} Suggest training: ${escapeHtml(train)}</li>`;
    })
    .join("");

  const count = (severity: string) => conflicts.filter((c) => c.severity === severity).length;

  const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>Roster preview ${month}</title>
<style>
  body { font-family: Segoe UI, Arial, sans-serif; font-size: 12px; margin: 16px; color: #111827; }
  h1 { font-size: 20px; } h2 { font-size: 16px; margin-top: 28px; }
  table { border-collapse: collapse; }
  th, td { border: 1px solid #e5e7eb; padding: 2px 4px; text-align: center; white-space: nowrap; }
  td { min-width: 34px; font-size: 11px; cursor: help; }
  th.name { text-align: left; position: sticky; left: 0; background: #fff; }
  td.pod { background: #111827; color: #fff; text-align: left; font-weight: 600; }
  .backup { color: #b91c1c; }
  .legend span { display: inline-block; padding: 2px 8px; margin-right: 6px; border: 1px solid #d1d5db; }
  li { margin-bottom: 6px; } li.HARD { color: #991b1b; } li.SOFT { color: #92400e; } li.INFO { color: #374151; }
  .wrap { overflow-x: auto; }
</style></head><body>
<h1>Roster preview: ${month}</h1>
<p>${entries.length} day-entries · <b style="color:#991b1b">${count("HARD")} HARD</b> · ${count("SOFT")} SOFT · ${count("INFO")} INFO.
Hover any cell to see why.</p>
<p class="legend"><span>CS NDR = own processes</span><span><b class="backup">CS*</b> = backup cover</span>
<span style="background:#dbeafe">OFF weekly off</span><span style="background:#fde68a">LV leave</span>
<span style="background:#e9d5ff">HOL holiday</span><span style="background:#bbf7d0">CO comp-off</span><span>· working, nothing due</span></p>
<h2>1. Roster (employees × days)</h2>
<div class="wrap"><table><tr><th class="name">Employee</th>${dayHeader}</tr>${rosterRows}</table></div>
<h2>2. Coverage (people working / people needed)</h2>
<div class="wrap"><table><tr><th class="name">Brand · Process</th>${dayHeader}</tr>${coverageRows}</table></div>
<h2>3. Conflicts</h2><ul>${conflictItems}</ul>
<h2>4. Risk report (HIGH / MEDIUM)</h2><ul>${riskItems}</ul>
</body></html>`;

  mkdirSync("out", { recursive: true });
  writeFileSync("out/roster-preview.html", html, "utf8");
  console.log(`Wrote out/roster-preview.html (${count("HARD")} HARD, ${count("SOFT")} SOFT, ${count("INFO")} INFO)`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
