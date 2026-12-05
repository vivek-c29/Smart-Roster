// /copilot?month=2027-01 - ask questions about the roster in plain English (USP 4).
import { aiConfigured } from "@/lib/ai/gemini";
import { prettyMonth } from "@/lib/labels";
import { MonthPicker } from "@/components/MonthPicker";
import { Copilot } from "@/components/Copilot";
import { pickMonth } from "@/lib/month";
import { EmptyState, PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function CopilotPage(props: PageProps<"/copilot">) {
  const params = await props.searchParams;
  const month = await pickMonth(params.month);

  return (
    <div className="space-y-4">
      <PageHeader
        title={`AI copilot · ${prettyMonth(month)}`}
        description="Ask about coverage, conflicts, people or what-if changes. The AI (Gemini) answers by calling the same engine the app uses, with read-only tools, so it cannot change anything. A what-if comes back with an Apply button: you decide."
      >
        <MonthPicker month={month} />
      </PageHeader>
      {aiConfigured() ? (
        <Copilot month={month} />
      ) : (
        <EmptyState>
          AI is not configured. Add <code>GEMINI_API_KEY</code> to the environment to enable the copilot.
        </EmptyState>
      )}
    </div>
  );
}
