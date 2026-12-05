// Dashboard: pick a month, generate the roster, and see coverage health and conflicts at a glance.
import Link from "next/link";
import { prisma } from "@/lib/db";
import { getRosterState, summarizeConflicts } from "@/lib/roster-service";
import { makeLabels, prettyDate, prettyMonth } from "@/lib/labels";
import { MonthPicker } from "@/components/MonthPicker";
import { GenerateButton } from "@/components/GenerateButton";
import { Card, EmptyState, PageHeader, SeverityBadge, StatCard } from "@/components/ui";
import { pickMonth } from "@/lib/month";

export const dynamic = "force-dynamic"; // always read live data

export default async function Dashboard(props: PageProps<"/">) {
  const params = await props.searchParams;
  const month = await pickMonth(params.month);

  const [state, savedMonths] = await Promise.all([
    getRosterState(month),
    prisma.roster.findMany({ select: { month: true, version: true }, orderBy: { month: "asc" } }),
  ]);
  const { input } = state;
  const labels = makeLabels(input);
  const activeEmployees = input.employees.filter((e) => e.active).length;
  const activeBrands = input.brands.filter((b) => b.active).length;

  const setupStats = [
    { label: "Pods", value: input.pods.length, href: "/setup/pods" },
    { label: "Employees", value: activeEmployees, href: "/setup/employees" },
    { label: "Brands", value: activeBrands, href: "/setup/brands" },
    { label: "Brand-process rules", value: input.brandProcesses.length, href: "/setup/brand-processes" },
  ];

  const monthHolidays = input.holidays.filter((h) => h.date.startsWith(month));
  const counts = summarizeConflicts(state.conflicts);
  const hardConflicts = state.conflicts.filter((c) => c.severity === "HARD");

  // Brand-processes with the most short days, for the "where are the gaps" table.
  const shortByBp: { bpId: string; short: number; required: number }[] = [];
  if (state.coverage) {
    for (const row of state.coverage.rows) {
      let short = 0;
      let required = 0;
      for (const cell of Object.values(row.days)) {
        if (cell.needed > 0) {
          required += 1;
          if (cell.covered < cell.needed) short += 1;
        }
      }
      if (short > 0) shortByBp.push({ bpId: row.brandProcessId, short, required });
    }
    shortByBp.sort((a, b) => b.short - a.short);
  }
  const coveragePct =
    state.coverage && state.coverage.requiredSlots > 0
      ? (100 * state.coverage.filledSlots) / state.coverage.requiredSlots
      : 0;

  return (
    <div className="space-y-6">
      <PageHeader title={`Dashboard · ${prettyMonth(month)}`}>
        <MonthPicker month={month} />
        <GenerateButton month={month} hasRoster={state.entries !== null} />
      </PageHeader>

      {state.entries === null || state.coverage === null ? (
        <EmptyState>
          No roster for <strong>{prettyMonth(month)}</strong> yet. Press <strong>Generate roster</strong> to plan the whole
          team for the month. The engine respects brand calendars, holidays, leave, weekly offs, minimum staffing, load
          limits and preferences, then validates the result.
        </EmptyState>
      ) : (
        <>
          {/* Roster health first: the numbers a manager checks every time. */}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard
              value={`${coveragePct.toFixed(1)}%`}
              label={`Required slots covered (${state.coverage.filledSlots} / ${state.coverage.requiredSlots})`}
              tone={coveragePct >= 99.95 ? "ok" : "hard"}
            />
            <StatCard value={counts.hard} label="HARD conflicts (must be resolved or accepted)" tone={counts.hard > 0 ? "hard" : "ok"} />
            <StatCard value={counts.soft} label="SOFT (preferences overridden, with reasons)" tone="soft" />
            <StatCard value={counts.info} label="INFO (holiday work, pending leave)" tone="info" />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <div className="mb-2 flex items-baseline justify-between">
                <h2 className="font-semibold">Coverage health</h2>
                <Link href={`/roster?month=${month}`} className="text-sm text-indigo-700 hover:underline">
                  Open roster →
                </Link>
              </div>
              {shortByBp.length === 0 ? (
                <p className="text-sm text-ok">Every brand-process is fully covered on every required day.</p>
              ) : (
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-gray-500 uppercase">
                    <tr>
                      <th className="py-1">Brand-process</th>
                      <th className="py-1">Short days</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shortByBp.map((row) => {
                      const bp = input.brandProcesses.find((b) => b.id === row.bpId);
                      return (
                        <tr key={row.bpId} className="border-t border-gray-100">
                          <td className="py-1">
                            <Link
                              href={`/roster?month=${month}&view=brand&key=${bp ? bp.brandId : ""}`}
                              className="text-indigo-700 hover:underline"
                            >
                              {labels.bpLabel[row.bpId]}
                            </Link>
                          </td>
                          <td className="py-1 text-hard">
                            {row.short} of {row.required} required days
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
              <p className="mt-3 text-xs text-gray-500">
                {state.coverage.rows.length} brand-processes checked across {prettyMonth(month)}.
                {monthHolidays.length > 0 &&
                  ` Holidays: ${monthHolidays.map((h) => `${h.name} (${prettyDate(h.date)})`).join(", ")}.`}
              </p>
            </Card>

            <Card>
              <h2 className="mb-2 font-semibold">HARD conflicts</h2>
              {hardConflicts.length === 0 ? (
                <p className="text-sm text-ok">None. Every mandatory rule is met.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {hardConflicts.slice(0, 8).map((c) => (
                    <li key={c.id} className="flex gap-2">
                      <SeverityBadge severity={c.severity} />
                      <span>{c.message}</span>
                    </li>
                  ))}
                  {hardConflicts.length > 8 && (
                    <li className="text-gray-500">...and {hardConflicts.length - 8} more in the roster view.</li>
                  )}
                </ul>
              )}
            </Card>
          </div>
        </>
      )}

      {/* Setup at a glance: smaller cards, each opens its setup screen. */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {setupStats.map((s) => (
          <Link
            key={s.label}
            href={s.href}
            className="flex items-baseline justify-between rounded-lg border border-gray-200 bg-white px-4 py-3 shadow-sm transition-colors hover:border-indigo-300"
          >
            <span className="text-sm text-gray-600">{s.label}</span>
            <span className="text-xl font-semibold tabular-nums">{s.value}</span>
          </Link>
        ))}
      </div>

      {savedMonths.length > 0 && (
        <p className="text-sm text-gray-500">
          Saved rosters:{" "}
          {savedMonths.map((r, i) => (
            <span key={r.month}>
              {i > 0 && ", "}
              <Link href={`/?month=${r.month}`} className="text-indigo-700 hover:underline">
                {prettyMonth(r.month)}
              </Link>{" "}
              (v{r.version})
            </span>
          ))}
        </p>
      )}
    </div>
  );
}
