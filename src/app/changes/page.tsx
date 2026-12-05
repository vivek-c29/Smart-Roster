// /changes?month=2027-01 - add a leave, preview its impact (what-if), then apply it.
import Link from "next/link";
import { loadEngineInput } from "@/lib/load";
import { prisma } from "@/lib/db";
import { makeLabels, prettyMonth } from "@/lib/labels";
import { MonthPicker } from "@/components/MonthPicker";
import { ChangeFlow } from "@/components/ChangeFlow";
import { pickMonth } from "@/lib/month";
import { EmptyState, PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function ChangesPage(props: PageProps<"/changes">) {
  const params = await props.searchParams;
  const month = await pickMonth(params.month);

  const [input, roster] = await Promise.all([
    loadEngineInput(month),
    prisma.roster.findUnique({ where: { month }, select: { id: true } }),
  ]);
  const labels = makeLabels(input);
  const employees = input.employees
    .filter((e) => e.active)
    .map((e) => ({ id: e.id, label: `${e.code} · ${e.name}` }));

  return (
    <div className="space-y-4">
      <PageHeader
        title={`Handle a change · ${prettyMonth(month)}`}
        description="Someone calls in sick or books leave after the roster is out. Preview the impact first: the engine re-plans only the affected people and weeks, picks ranked backups (same pod, trained, lowest load), and tells you if a brand would still be short. Then apply it in one click."
      >
        <MonthPicker month={month} />
      </PageHeader>
      {roster === null ? (
        <EmptyState>
          No roster for {prettyMonth(month)} yet. <Link href={`/?month=${month}`} className="text-indigo-700 underline">Generate it first</Link>.
        </EmptyState>
      ) : (
        <ChangeFlow month={month} employees={employees} employeeNames={labels.employeeName} bpLabels={labels.bpLabel} />
      )}
    </div>
  );
}
