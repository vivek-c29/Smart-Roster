// Dashboard: pick a month, generate the roster, and see coverage health and conflicts at a glance.
import Link from "next/link";
import { prisma } from "@/lib/db";
import { getRosterState, summarizeConflicts } from "@/lib/roster-service";
import { makeLabels, prettyDate, prettyMonth } from "@/lib/labels";
import { MonthPicker } from "@/components/MonthPicker";
import { GenerateButton } from "@/components/GenerateButton";
import { Card, SeverityBadge } from "@/components/ui";

export const dynamic = "force-dynamic"; // always read live data

function pickMonth(value: string | string[] | undefined): string {
  if (typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return value;
  return "2027-01"; // the demo month (includes Republic Day)
}

export default async function Dashboard(props: PageProps<"/">) {
  const params = await props.searchParams;
  const month = pickMonth(params.month);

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
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <MonthPicker month={month} />
        <GenerateButton month={month} hasRoster={state.entries !== null} />
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {setupStats.map((s) => (
          <Link key={s.label} href={s.href} className="rounded-lg border border-gray-200 bg-white p-3 hover:border-indigo-300">
            <div className="text-2xl font-semibold">{s.value}</div>
            <div className="text-sm text-gray-600">{s.label}</div>
          </Link>
        ))}
      </div>

      {state.entries === null || state.coverage === null ? (
        <Card>
          <p className="text-gray-700">
            No roster for <strong>{prettyMonth(month)}</strong> yet. Press <strong>Generate roster</strong> to plan the whole
            team for the month. The engine respects brand calendars, holidays, leave, weekly offs, minimum staffing, load
            limits and preferences, then validates the result.
          </p>
        </Card>
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-4">
            <Card>
              <div className={`text-3xl font-semibold ${coveragePct >= 99.95 ? "text-emerald-700" : "text-amber-700"}`}>
                {coveragePct.toFixed(1)}%
              </div>
              <div className="text-sm text-gray-600">
                Required slots covered ({state.coverage.filledSlots} / {state.coverage.requiredSlots})
              </div>
            </Card>
            <Card>
              <div className="text-3xl font-semibold text-red-700">{counts.hard}</div>
              <div className="text-sm text-gray-600">HARD conflicts (must be resolved or accepted)</div>
            </Card>
            <Card>
              <div className="text-3xl font-semibold text-amber-700">{counts.soft}</div>
              <div className="text-sm text-gray-600">SOFT (preferences overridden, with reasons)</div>
            </Card>
            <Card>
              <div className="text-3xl font-semibold text-sky-700">{counts.info}</div>
              <div className="text-sm text-gray-600">INFO (holiday work, pending leave)</div>
            </Card>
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
                <p className="text-sm text-emerald-700">Every brand-process is fully covered on every required day.</p>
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
                          <td className="py-1 text-red-700">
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
                <p className="text-sm text-emerald-700">None. Every mandatory rule is met.</p>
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
