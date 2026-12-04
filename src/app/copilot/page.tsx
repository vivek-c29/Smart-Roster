// /copilot?month=2027-01 - ask questions about the roster in plain English (USP 4).
import { aiConfigured } from "@/lib/ai/gemini";
import { prettyMonth } from "@/lib/labels";
import { MonthPicker } from "@/components/MonthPicker";
import { Copilot } from "@/components/Copilot";

export const dynamic = "force-dynamic";

export default async function CopilotPage(props: PageProps<"/copilot">) {
  const params = await props.searchParams;
  const month = typeof params.month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month) ? params.month : "2027-01";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="text-2xl font-semibold">AI copilot · {prettyMonth(month)}</h1>
        <MonthPicker month={month} />
      </div>
      <p className="max-w-3xl text-sm text-gray-600">
        Ask about coverage, conflicts, people or what-if changes. The AI (Gemini) answers by calling the same engine
        the app uses, with read-only tools, so it cannot change anything. A what-if comes back with an Apply button:
        you decide.
      </p>
      {aiConfigured() ? (
        <Copilot month={month} />
      ) : (
        <p className="rounded-md border border-dashed bg-white p-6 text-center text-gray-600">
          AI is not configured. Add <code>GEMINI_API_KEY</code> to the environment to enable the copilot.
        </p>
      )}
    </div>
  );
}
