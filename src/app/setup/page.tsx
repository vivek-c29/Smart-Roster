// /setup - overview of every setup section with record counts.
import Link from "next/link";
import { prisma } from "@/lib/db";
import { ENTITIES, type EntityKey } from "@/lib/setup-config";
import { SetupTabs } from "@/components/SetupTabs";
import { RosterRulesForm } from "@/components/RosterRulesForm";
import { DEFAULT_MAX_CONSECUTIVE_WORK_DAYS } from "@/lib/engine/streak";

export const dynamic = "force-dynamic";

export default async function SetupHome() {
  const [pods, employees, processes, brands, bps, overrides, assignments, holidays, leaves, settings] = await Promise.all([
    prisma.pod.count(),
    prisma.employee.count(),
    prisma.process.count(),
    prisma.brand.count(),
    prisma.brandProcess.count(),
    prisma.coverageOverride.count(),
    prisma.assignment.count(),
    prisma.holiday.count(),
    prisma.leave.count(),
    prisma.rosterSettings.findUnique({ where: { id: "default" } }),
  ]);
  const counts: Record<EntityKey, number> = {
    pods,
    employees,
    processes,
    brands,
    "brand-processes": bps,
    overrides,
    assignments,
    holidays,
    leaves,
  };

  return (
    <div>
      <h1 className="mb-1 text-2xl font-semibold">Setup</h1>
      <p className="mb-4 text-sm text-gray-600">
        Everything the roster depends on is editable here, with no code changes. Saving a change automatically
        repairs any generated roster (only the affected people and weeks are re-planned).
      </p>
      <SetupTabs current={null} />
      <RosterRulesForm
        maxConsecutiveWorkDays={settings ? settings.maxConsecutiveWorkDays : DEFAULT_MAX_CONSECUTIVE_WORK_DAYS}
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {ENTITIES.map((entity) => (
          <Link
            key={entity.key}
            href={`/setup/${entity.key}`}
            className="rounded-lg border border-gray-200 bg-white p-4 hover:border-indigo-300 hover:shadow-sm"
          >
            <div className="flex items-baseline justify-between">
              <h2 className="font-semibold">{entity.title}</h2>
              <span className="text-2xl font-semibold text-indigo-700">{counts[entity.key]}</span>
            </div>
            <p className="mt-1 text-sm text-gray-600">{entity.description}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
