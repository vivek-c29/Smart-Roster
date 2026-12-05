// USP 3 - Single-point-of-failure risk report.
// Looks only at staffing structure (who is trained on what), not at a specific roster, and
// answers: "If one person is away, which brand-processes break?"
//
//   HIGH   - trained people <= people needed: any single absence leaves a gap
//   MEDIUM - exactly one spare person on a process that runs 7 days a week
//   LOW    - enough depth
import { bpLabel, buildContext, employeeName, trainedIds, type EngineContext } from "./context";
import type { EmployeeImpact, EngineInput, RiskItem, RiskLevel } from "./types";

export function analyzeRisk(input: EngineInput): RiskItem[] {
  const ctx = buildContext(input);
  const items: RiskItem[] = [];

  for (const bp of ctx.activeBrandProcesses) {
    const primaryIds = ctx.primaryIdsByBp[bp.id] ?? [];
    const backupIds = ctx.backupIdsByBp[bp.id] ?? [];
    const trainedCount = primaryIds.length + backupIds.length;
    const maxNeeded = highestRequirement(ctx, bp.id);
    const sevenDays = bp.operatingWeekdays.length === 7;
    const label = bpLabel(ctx, bp.id);

    let level: RiskLevel = "LOW";
    let reason = `${trainedCount} trained for a need of ${maxNeeded}: enough depth.`;
    if (trainedCount === 0) {
      level = "HIGH";
      reason = `Nobody is assigned to ${label}.`;
    } else if (trainedCount <= maxNeeded) {
      level = "HIGH";
      const names = trainedIds(ctx, bp.id).map((id) => employeeName(ctx, id)).join(", ");
      reason =
        `Only ${trainedCount} trained (${names}) for a need of ${maxNeeded}. ` +
        `Every weekly off, leave or sick day leaves ${label} short.`;
    } else if (trainedCount === maxNeeded + 1 && sevenDays) {
      level = "MEDIUM";
      reason =
        `Runs 7 days a week with just one spare person. If the backup is away at the same time ` +
        `as a primary, ${label} has a gap.`;
    }

    items.push({
      brandProcessId: bp.id,
      level,
      primaryIds,
      backupIds,
      reason,
      crossTrainIds: level === "LOW" ? [] : crossTrainCandidates(ctx, bp.id),
    });
  }

  const order = { HIGH: 0, MEDIUM: 1, LOW: 2 };
  items.sort((a, b) => {
    const diff = order[a.level] - order[b.level];
    if (diff !== 0) return diff;
    return bpLabel(ctx, a.brandProcessId).localeCompare(bpLabel(ctx, b.brandProcessId));
  });
  return items;
}

/**
 * People risk: for each employee, which brand-processes would be left short if they were away.
 * A brand-process "breaks" when the trained people WITHOUT this person are fewer than it needs.
 * Sorted by how much breaks, worst first. People whose absence breaks nothing are left out.
 */
export function employeeImpact(input: EngineInput): EmployeeImpact[] {
  const ctx = buildContext(input);
  const impacts: EmployeeImpact[] = [];

  for (const employee of ctx.employees) {
    const breaksBpIds: string[] = [];
    const brandIds = new Set<string>();

    for (const bp of ctx.activeBrandProcesses) {
      const trained = trainedIds(ctx, bp.id);
      if (!trained.includes(employee.id)) continue;
      const othersLeft = trained.length - 1;
      if (othersLeft < highestRequirement(ctx, bp.id)) {
        breaksBpIds.push(bp.id);
        brandIds.add(bp.brandId);
      }
    }
    if (breaksBpIds.length === 0) continue;

    const labels = breaksBpIds.map((id) => bpLabel(ctx, id)).join(", ");
    impacts.push({
      employeeId: employee.id,
      breaksBpIds,
      brandCount: brandIds.size,
      reason:
        `If ${employee.name} is away, nobody else trained can keep ${labels} fully staffed` +
        (brandIds.size > 1 ? ` (${brandIds.size} brands affected at once).` : "."),
    });
  }

  impacts.sort((a, b) => {
    if (b.breaksBpIds.length !== a.breaksBpIds.length) return b.breaksBpIds.length - a.breaksBpIds.length;
    const codeA = ctx.employeeById[a.employeeId].code;
    const codeB = ctx.employeeById[b.employeeId].code;
    return codeA.localeCompare(codeB);
  });
  return impacts;
}

/** The largest number of people this process ever needs (normal minimum or any override). */
function highestRequirement(ctx: EngineContext, bpId: string): number {
  let highest = ctx.brandProcessById[bpId].minStaff;
  for (const o of ctx.overridesByBp[bpId] ?? []) {
    if (o.minStaff > highest) highest = o.minStaff;
  }
  return highest;
}

/** Up to 2 people from the brand's pod, not yet trained, with the fewest assignments. */
function crossTrainCandidates(ctx: EngineContext, bpId: string): string[] {
  const brandPodId = ctx.brandById[ctx.brandProcessById[bpId].brandId]?.podId;
  const trained = trainedIds(ctx, bpId);
  const podMates = brandPodId ? (ctx.employeesByPod[brandPodId] ?? []) : [];
  return podMates
    .filter((e) => !trained.includes(e.id))
    .map((e) => ({
      id: e.id,
      code: e.code,
      load: (ctx.primaryBpIdsByEmployee[e.id] ?? []).length + (ctx.backupBpIdsByEmployee[e.id] ?? []).length,
    }))
    .sort((a, b) => a.load - b.load || a.code.localeCompare(b.code))
    .slice(0, 2)
    .map((c) => c.id);
}
