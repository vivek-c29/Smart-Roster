"use client";
// "Generate roster" button: builds the whole month from scratch (steps 1-5) and saves it.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "./ui";
import { callApi } from "@/lib/client-api";

type Result = { entries: number; hard: number; soft: number; info: number };

export function GenerateButton(props: { month: string; hasRoster: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function generate() {
    if (props.hasRoster && !window.confirm("Regenerate from scratch? Manual edits for this month will be replaced.")) {
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const result = await callApi<Result>("/api/roster/generate", "POST", { month: props.month });
      setMessage(`Generated ${result.entries} employee-days: ${result.hard} HARD, ${result.soft} SOFT, ${result.info} INFO.`);
      router.refresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Generation failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button onClick={generate} disabled={busy}>
        {busy ? "Generating..." : props.hasRoster ? "Regenerate roster" : "Generate roster"}
      </Button>
      {message && <span className="text-sm text-gray-700">{message}</span>}
    </div>
  );
}
