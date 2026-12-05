"use client";
// Live list of conflicts. It always reflects the latest validateRoster() result, because the
// page re-runs the validator on every load and after every edit.
import { useState } from "react";
import { SeverityBadge, Spinner } from "../ui";
import { callApi } from "@/lib/client-api";
import { SimpleMarkdown } from "../SimpleMarkdown";
import { prettyDate } from "@/lib/labels";
import type { Conflict, Severity, Suggestion } from "@/lib/engine/types";

/** Suggestions that the app can apply with one click. The others need a human decision. */
export function canApply(s: Suggestion): boolean {
  return s.kind === "ASSIGN_BACKUP" || s.kind === "MOVE_WEEKLY_OFF" || s.kind === "TRAIN_BACKUP";
}

type ItemProps = {
  conflict: Conflict;
  explainMonth?: string | null; // set when AI is configured: shows an "Explain" button
  busy: boolean;
  onApply: (s: Suggestion) => void;
  onFocus?: (c: Conflict) => void;
};

export function ConflictItem(props: ItemProps) {
  const c = props.conflict;
  const [explanation, setExplanation] = useState<string | null>(null);
  const [explaining, setExplaining] = useState(false);
  // Index of the suggestion whose Apply was clicked, so only that button shows a spinner.
  const [clicked, setClicked] = useState<number | null>(null);

  async function explain() {
    if (explaining) return; // no double submit
    setExplaining(true);
    try {
      const result = await callApi<{ text: string }>("/api/ai/explain", "POST", { month: props.explainMonth, conflictId: c.id });
      setExplanation(result.text);
    } catch (err) {
      setExplanation(err instanceof Error ? err.message : "Could not explain this conflict.");
    } finally {
      setExplaining(false);
    }
  }

  return (
    <li className="rounded-md border border-gray-200 bg-white p-2.5 text-sm">
      <div className="mb-1 flex items-center gap-2">
        <SeverityBadge severity={c.severity} />
        <span className="text-xs font-medium text-gray-500">{c.type.replaceAll("_", " ").toLowerCase()}</span>
        {c.date && (
          <button
            onClick={() => props.onFocus && props.onFocus(c)}
            className="ml-auto text-xs text-indigo-700 hover:underline"
            title="Show in the grid"
          >
            {prettyDate(c.date)}
          </button>
        )}
      </div>
      <p className="text-gray-800">{c.message}</p>
      {props.explainMonth && explanation === null && (
        <button
          onClick={explain}
          disabled={explaining}
          className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-purple-700 hover:underline disabled:cursor-wait disabled:opacity-70"
        >
          {explaining ? (
            <>
              <Spinner className="h-3 w-3" /> Asking the AI… (~10 s)
            </>
          ) : (
            "✨ Explain (AI)"
          )}
        </button>
      )}
      {explanation !== null && (
        <div className="mt-1 rounded bg-purple-50 p-2 text-xs text-gray-800">
          <SimpleMarkdown text={explanation} />
        </div>
      )}
      {c.suggestions.length > 0 && (
        <ul className="mt-2 space-y-1">
          {c.suggestions.map((s, index) => (
            <li key={index} className="flex items-start gap-2 text-xs text-gray-600">
              <span className="mt-0.5">→</span>
              <span className="flex-1">{s.text}</span>
              {canApply(s) && (
                <button
                  disabled={props.busy}
                  onClick={() => {
                    setClicked(index);
                    props.onApply(s);
                  }}
                  className="inline-flex items-center gap-1 rounded bg-indigo-600 px-2 py-0.5 font-medium text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {props.busy && clicked === index ? (
                    <>
                      <Spinner className="h-3 w-3" /> Applying…
                    </>
                  ) : (
                    "Apply"
                  )}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

type PanelProps = {
  conflicts: Conflict[];
  explainMonth: string | null;
  busy: boolean;
  onApply: (s: Suggestion) => void;
  onFocus: (c: Conflict) => void;
};

export function ConflictPanel(props: PanelProps) {
  const [show, setShow] = useState<Record<Severity, boolean>>({ HARD: true, SOFT: true, INFO: false });

  const counts: Record<Severity, number> = { HARD: 0, SOFT: 0, INFO: 0 };
  for (const c of props.conflicts) counts[c.severity] += 1;
  const visible = props.conflicts.filter((c) => show[c.severity]);
  const severities: Severity[] = ["HARD", "SOFT", "INFO"];

  return (
    <div className="rounded-lg border border-gray-200 bg-gray-50">
      <div className="border-b border-gray-200 px-3 py-2">
        <h2 className="font-semibold">Conflicts</h2>
        <div className="mt-1 flex gap-3 text-xs">
          {severities.map((severity) => (
            <label key={severity} className="flex cursor-pointer items-center gap-1">
              <input
                type="checkbox"
                checked={show[severity]}
                onChange={(e) => setShow({ ...show, [severity]: e.target.checked })}
              />
              {severity} ({counts[severity]})
            </label>
          ))}
        </div>
      </div>
      {visible.length === 0 ? (
        <p className="p-4 text-sm text-gray-500">
          {counts.HARD === 0 ? "No HARD conflicts: every rule is met." : "Nothing to show with these filters."}
        </p>
      ) : (
        <ul className="max-h-[70vh] space-y-2 overflow-y-auto p-2">
          {visible.map((c) => (
            <ConflictItem
              key={c.id}
              conflict={c}
              explainMonth={props.explainMonth}
              busy={props.busy}
              onApply={props.onApply}
              onFocus={props.onFocus}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
