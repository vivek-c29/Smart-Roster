// /risk - single-point-of-failure report (USP 3).
// Looks at the staffing structure (who is trained on what), not at one month's roster:
// "If someone is away, which brand-processes break, and who should we cross-train?"
import { loadEngineInput } from "@/lib/load";
import { analyzeRisk, employeeImpact } from "@/lib/engine";
import { makeLabels } from "@/lib/labels";
import { RiskView } from "@/components/RiskView";
import { currentMonth } from "@/lib/month";

export const dynamic = "force-dynamic";

export default async function RiskPage() {
  // Risk depends on assignments and rules, not on dates, so any month gives the same answer.
  // We load the current month only because loadEngineInput needs one.
  const input = await loadEngineInput(currentMonth());
  const risks = analyzeRisk(input);
  const impacts = employeeImpact(input);
  const labels = makeLabels(input);

  // Pod of each brand-process (through its brand), for the pod filter.
  const podByBp: Record<string, string> = {};
  for (const bp of input.brandProcesses) {
    const brand = input.brands.find((b) => b.id === bp.brandId);
    if (brand) podByBp[bp.id] = brand.podId;
  }
  const podByEmployee: Record<string, string> = {};
  for (const e of input.employees) podByEmployee[e.id] = e.podId;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Risk report</h1>
        <p className="max-w-3xl text-sm text-gray-600">
          Where is the team one absence away from a gap? This checks who is trained on each brand-process against how
          many people it needs, and suggests who to cross-train (same pod, fewest current assignments). Training someone
          adds a BACKUP assignment and repairs saved rosters automatically.
        </p>
      </div>
      <RiskView
        risks={risks}
        impacts={impacts}
        pods={input.pods}
        podByBp={podByBp}
        podByEmployee={podByEmployee}
        employeeNames={labels.employeeName}
        bpLabels={labels.bpLabel}
      />
    </div>
  );
}
