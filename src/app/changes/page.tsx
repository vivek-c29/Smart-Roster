// /changes?month=2027-01 - add a leave, preview its impact (what-if), then apply it.
import Link from "next/link";
import { loadEngineInput } from "@/lib/load";
import { prisma } from "@/lib/db";
import { makeLabels, prettyMonth } from "@/lib/labels";
import { MonthPicker } from "@/components/MonthPicker";
import { ChangeFlow } from "@/components/ChangeFlow";

export const dynamic = "force-dynamic";

export default async function ChangesPage(props: PageProps<"/changes">) {
  const params = await props.searchParams;
  const month = typeof params.month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month) ? params.month : "2027-01";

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
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="text-2xl font-semibold">Handle a change · {prettyMonth(month)}</h1>
        <MonthPicker month={month} />
      </div>
      <p className="max-w-3xl text-sm text-gray-600">
        Someone calls in sick or books leave after the roster is out. Preview the impact first: the engine re-plans only
        the affected people and weeks, picks ranked backups (same pod, trained, lowest load), and tells you if a brand
        would still be short. Then apply it in one click.
      </p>
      {roster === null ? (
        <p className="rounded-md border border-dashed bg-white p-6 text-center text-gray-600">
          No roster for {prettyMonth(month)} yet. <Link href={`/?month=${month}`} className="text-indigo-700 underline">Generate it first</Link>.
        </p>
      ) : (
        <ChangeFlow month={month} employees={employees} employeeNames={labels.employeeName} bpLabels={labels.bpLabel} />
      )}
    </div>
  );
}
