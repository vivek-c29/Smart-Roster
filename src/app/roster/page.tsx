// /roster?month=2027-01&view=brand&key=<id> - the roster grid with Group-by views.
// Server Component: loads the roster, re-validates it, and passes plain data to RosterView.
import Link from "next/link";
import { getRosterState } from "@/lib/roster-service";
import { defaultKey, type GroupBy } from "@/lib/roster-view";
import { prettyMonth } from "@/lib/labels";
import { MonthPicker } from "@/components/MonthPicker";
import { GenerateButton } from "@/components/GenerateButton";
import { RosterView } from "@/components/roster/RosterView";
import { DownloadButton } from "@/components/DownloadButton";
import { aiConfigured } from "@/lib/ai/gemini";
import { pickMonth } from "@/lib/month";
import { EmptyState, PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";

const VIEWS: GroupBy[] = ["company", "pod", "brand", "process", "employee"];

export default async function RosterPage(props: PageProps<"/roster">) {
  const params = await props.searchParams;
  const month = await pickMonth(params.month);
  const viewParam = typeof params.view === "string" ? params.view : "company";
  const groupBy: GroupBy = VIEWS.find((v) => v === viewParam) ?? "company";

  const state = await getRosterState(month);
  const key = typeof params.key === "string" ? params.key : defaultKey(state.input, groupBy);

  return (
    <div className="space-y-4">
      <PageHeader title={`Roster · ${prettyMonth(month)}`}>
        <MonthPicker month={month} />
        {state.version !== null && <span className="text-sm text-gray-500">version {state.version}</span>}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {state.entries !== null && (
            <>
              <DownloadButton
                url={`/api/roster/export?month=${month}&format=grid`}
                fileName={`roster-${month}-grid.csv`}
                label="CSV (grid)"
              />
              <DownloadButton
                url={`/api/roster/export?month=${month}&format=detailed`}
                fileName={`roster-${month}-detailed.csv`}
                label="CSV (detailed, with reasons)"
              />
            </>
          )}
          <Link href={`/changes?month=${month}`} className="text-sm text-indigo-700 hover:underline">
            Add leave (what-if) →
          </Link>
        </div>
      </PageHeader>

      {state.entries === null || state.coverage === null ? (
        <EmptyState>
          <p className="mb-4">No roster for {prettyMonth(month)} yet.</p>
          <GenerateButton month={month} hasRoster={false} />
        </EmptyState>
      ) : (
        <RosterView
          month={month}
          input={{ ...state.input, previousEntries: [] }} // the browser doesn't need last month's rows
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
