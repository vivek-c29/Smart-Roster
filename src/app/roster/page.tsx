// /roster?month=2027-01&view=brand&key=<id> - the roster grid with Group-by views.
// Server Component: loads the roster, re-validates it, and passes plain data to RosterView.
import Link from "next/link";
import { getRosterState } from "@/lib/roster-service";
import { defaultKey, type GroupBy } from "@/lib/roster-view";
import { prettyMonth } from "@/lib/labels";
import { MonthPicker } from "@/components/MonthPicker";
import { GenerateButton } from "@/components/GenerateButton";
import { RosterView } from "@/components/roster/RosterView";
import { aiConfigured } from "@/lib/ai/gemini";

export const dynamic = "force-dynamic";

const VIEWS: GroupBy[] = ["company", "pod", "brand", "process", "employee"];

function pickMonth(value: string | string[] | undefined): string {
  if (typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return value;
  return "2027-01"; // the demo month
}

export default async function RosterPage(props: PageProps<"/roster">) {
  const params = await props.searchParams;
  const month = pickMonth(params.month);
  const viewParam = typeof params.view === "string" ? params.view : "company";
  const groupBy: GroupBy = VIEWS.find((v) => v === viewParam) ?? "company";

  const state = await getRosterState(month);
  const key = typeof params.key === "string" ? params.key : defaultKey(state.input, groupBy);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="text-2xl font-semibold">Roster · {prettyMonth(month)}</h1>
        <MonthPicker month={month} />
        {state.version !== null && <span className="text-sm text-gray-500">version {state.version}</span>}
        <div className="ml-auto flex items-center gap-3">
          {state.entries !== null && (
            <>
              {/* Plain links: the browser downloads the CSV the API returns. */}
              <a href={`/api/roster/export?month=${month}&format=grid`} className="text-sm text-indigo-700 hover:underline">
                ⬇ CSV (grid)
              </a>
              <a href={`/api/roster/export?month=${month}&format=detailed`} className="text-sm text-indigo-700 hover:underline">
                ⬇ CSV (detailed, with reasons)
              </a>
            </>
          )}
          <Link href={`/changes?month=${month}`} className="text-sm text-indigo-700 hover:underline">
            Add leave (what-if) →
          </Link>
        </div>
      </div>

      {state.entries === null || state.coverage === null ? (
        <div className="rounded-lg border border-dashed border-gray-300 bg-white p-10 text-center">
          <p className="mb-4 text-gray-600">No roster for {prettyMonth(month)} yet.</p>
          <div className="flex justify-center">
            <GenerateButton month={month} hasRoster={false} />
          </div>
        </div>
      ) : (
        <RosterView
          month={month}
          input={state.input}
          entries={state.entries}
          conflicts={state.conflicts}
          coverage={state.coverage}
          initialGroupBy={groupBy}
          initialKey={key}
          aiEnabled={aiConfigured()}
        />
      )}
    </div>
  );
}
