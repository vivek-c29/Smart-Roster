// /fairness?month=2027-01 - how evenly weekly offs, Sundays and backup work are shared (USP 5).
import Link from "next/link";
import { getRosterState } from "@/lib/roster-service";
import { fairnessReport } from "@/lib/engine";
import { WEEKDAY_NAMES, makeLabels, prettyMonth } from "@/lib/labels";
import { MonthPicker } from "@/components/MonthPicker";
import { Card } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function FairnessPage(props: PageProps<"/fairness">) {
  const params = await props.searchParams;
  const month = typeof params.month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month) ? params.month : "2027-01";
  const state = await getRosterState(month);
  const labels = makeLabels(state.input);

  const header = (
    <div className="flex flex-wrap items-center gap-4">
      <h1 className="text-2xl font-semibold">Fairness · {prettyMonth(month)}</h1>
      <MonthPicker month={month} />
    </div>
  );

  if (!state.entries) {
    return (
      <div className="space-y-4">
        {header}
        <p className="rounded-md border border-dashed bg-white p-6 text-center text-gray-600">
          No roster for {prettyMonth(month)} yet.{" "}
          <Link href={`/?month=${month}`} className="text-indigo-700 underline">Generate it first</Link>.
        </p>
      </div>
    );
  }

  const report = fairnessReport(state.input, state.entries);
  const employeeById: Record<string, (typeof state.input.employees)[number]> = {};
  for (const e of state.input.employees) employeeById[e.id] = e;

  let totalBackup = 0;
  let prefOffs = 0;
  let prefHonoured = 0;
  for (const row of report.rows) {
    totalBackup += row.backupCovers;
    if (row.hasPreference) {
      prefOffs += row.weeklyOffs;
      prefHonoured += row.preferredHonoured;
    }
  }
  const prefPct = prefOffs > 0 ? Math.round((100 * prefHonoured) / prefOffs) : 100;
  const avgBackup = report.rows.length > 0 ? totalBackup / report.rows.length : 0;

  return (
    <div className="space-y-4">
      {header}
      <p className="max-w-3xl text-sm text-gray-600">
        Fairness is built into how weekly offs are chosen: each Sunday off a person already has makes another Sunday
        cost more for them, and each week the people with the fewest Sunday offs so far choose first (only people with
        no backup choose before them, so clients stay covered). Coverage (HARD) always
        comes first, so someone who is the only person on a 7-day brand may get fewer Sundays; the roster explains why.
      </p>

      <div className="grid gap-3 md:grid-cols-4">
        <Card>
          <div className="text-3xl font-semibold">{report.averageSundayOffs}</div>
          <div className="text-sm text-gray-600">Average Sunday offs (people who want Sundays)</div>
        </Card>
        <Card>
          <div className="text-3xl font-semibold">{report.minSundayOffs} – {report.maxSundayOffs}</div>
          <div className="text-sm text-gray-600">Fewest – most Sunday offs (same group)</div>
        </Card>
        <Card>
          <div className="text-3xl font-semibold">{prefPct}%</div>
          <div className="text-sm text-gray-600">Weekly offs on a preferred day ({prefHonoured}/{prefOffs})</div>
        </Card>
        <Card>
          <div className="text-3xl font-semibold">{avgBackup.toFixed(1)}</div>
          <div className="text-sm text-gray-600">Average backup-cover days per person</div>
        </Card>
      </div>

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-gray-500 uppercase">
              <tr>
                <th className="py-1 pr-3">Employee</th>
                <th className="py-1 pr-3">Pod</th>
                <th className="py-1 pr-3">Prefers</th>
                <th className="py-1 pr-3 text-right">Working</th>
                <th className="py-1 pr-3 text-right">Weekly offs</th>
                <th className="py-1 pr-3 text-right">Sunday offs</th>
                <th className="py-1 pr-3 text-right">vs avg</th>
                <th className="py-1 pr-3 text-right">Weekend offs</th>
                <th className="py-1 pr-3 text-right">Preferred honoured</th>
                <th className="py-1 pr-3 text-right">Backup covers</th>
                <th className="py-1 pr-3 text-right">Holidays worked</th>
                <th className="py-1 text-right">Leave</th>
              </tr>
            </thead>
            <tbody>
              {report.rows.map((row) => {
                const e = employeeById[row.employeeId];
                // Highlight people at least 1.5 Sundays away from the team average.
                // Only for people who want Sundays off; others asked for a different day.
                let diffClass = "text-gray-500";
                if (row.sundayDiff !== null && row.sundayDiff <= -1.5) diffClass = "font-semibold text-red-700";
                if (row.sundayDiff !== null && row.sundayDiff >= 1.5) diffClass = "font-semibold text-sky-700";
                const highBackup = row.backupCovers >= avgBackup * 2 && row.backupCovers >= 4;
                return (
                  <tr key={row.employeeId} className="border-t border-gray-100">
                    <td className="py-1.5 pr-3 whitespace-nowrap">
                      <Link
                        href={`/roster?month=${month}&view=employee&key=${row.employeeId}`}
                        className="text-indigo-700 hover:underline"
                      >
                        <span className="font-mono text-gray-500">{e.code}</span> {e.name}
                      </Link>
                    </td>
                    <td className="py-1.5 pr-3 whitespace-nowrap">{labels.podName[e.podId]}</td>
                    <td className="py-1.5 pr-3">{e.preferredOffDays.map((d) => WEEKDAY_NAMES[d]).join(", ") || "-"}</td>
                    <td className="py-1.5 pr-3 text-right">{row.workingDays}</td>
                    <td className="py-1.5 pr-3 text-right">{row.weeklyOffs}</td>
                    <td className="py-1.5 pr-3 text-right font-medium">{row.sundayOffs}</td>
                    <td className={`py-1.5 pr-3 text-right ${diffClass}`} title={row.sundayDiff === null ? "Prefers another day off" : ""}>
                      {row.sundayDiff === null ? "-" : `${row.sundayDiff > 0 ? "+" : ""}${row.sundayDiff}`}
                    </td>
                    <td className="py-1.5 pr-3 text-right">{row.weekendOffs}</td>
                    <td className="py-1.5 pr-3 text-right">
                      {row.hasPreference ? `${row.preferredHonoured}/${row.weeklyOffs}` : "-"}
                    </td>
                    <td className={`py-1.5 pr-3 text-right ${highBackup ? "font-semibold text-orange-700" : ""}`}>
                      {row.backupCovers}
                    </td>
                    <td className="py-1.5 pr-3 text-right">{row.holidaysWorked}</td>
                    <td className="py-1.5 text-right">{row.leaveDays}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-gray-500">
          &quot;vs avg&quot; compares only people who prefer Sunday or have no preference (&quot;-&quot; = prefers another day).
          Red = at least 1.5 Sundays below that average; orange = backup covers at least double the team average.
          Click a name for that person&apos;s month and the reason behind each day.
        </p>
      </Card>
    </div>
  );
}
