"use client";
// A download button for the CSV export. A plain link gives no feedback while the server builds
// the file, so we fetch it ourselves, show a spinner, then hand the file to the browser.
import { useState } from "react";
import { Button } from "./ui";
import { showToast } from "./Toaster";

export function DownloadButton(props: { url: string; fileName: string; label: string }) {
  const [busy, setBusy] = useState(false);

  async function download() {
    if (busy) return; // no double submit
    setBusy(true);
    try {
      const response = await fetch(props.url);
      if (!response.ok) throw new Error(`Export failed (${response.status}).`);
      const blob = await response.blob();
      // Make a temporary link to the downloaded file and "click" it, so the browser saves it.
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = props.fileName;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000); // free the memory once the save has started
      showToast(`Downloaded ${props.fileName}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Export failed.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button variant="secondary" small onClick={download} busy={busy} busyLabel="Exporting…">
      ⬇ {props.label}
    </Button>
  );
}
