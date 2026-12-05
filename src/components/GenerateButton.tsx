"use client";
// "Generate roster" button: builds the whole month from scratch (steps 1-5) and saves it.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "./ui";
import { showToast } from "./Toaster";
import { callApi } from "@/lib/client-api";

type Result = { entries: number; hard: number; soft: number; info: number };

export function GenerateButton(props: { month: string; hasRoster: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  // refreshing stays true until the page has re-loaded with the new roster (React transition).
  const [refreshing, startRefresh] = useTransition();

  async function generate() {
    if (busy || refreshing) return; // no double submit
    if (props.hasRoster && !window.confirm("Regenerate from scratch? Manual edits for this month will be replaced.")) {
      return;
    }
    setBusy(true);
    try {
      const result = await callApi<Result>("/api/roster/generate", "POST", { month: props.month });
      showToast(`Generated ${result.entries} employee-days: ${result.hard} HARD, ${result.soft} SOFT, ${result.info} INFO.`);
      startRefresh(() => router.refresh());
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Generation failed.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button onClick={generate} busy={busy || refreshing} busyLabel={busy ? "Generating…" : "Loading roster…"}>
      {props.hasRoster ? "Regenerate roster" : "Generate roster"}
    </Button>
  );
}
