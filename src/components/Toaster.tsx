"use client";
// A tiny hand-written toast (pop-up message in the bottom-right corner).
//
// How it works: any component calls showToast("Saved.") or showToast("Oops", "error").
// That sends a browser event; the single <Toaster /> in the layout listens for it,
// shows the message, and removes it after a few seconds. No context or library needed.
import { useEffect, useState } from "react";

type ToastKind = "success" | "error";
type ToastItem = { id: number; text: string; kind: ToastKind };

const EVENT_NAME = "smart-roster-toast";

export function showToast(text: string, kind: ToastKind = "success") {
  window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: { text, kind } }));
}

export function Toaster() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    let nextId = 1;
    function onToast(event: Event) {
      const detail = (event as CustomEvent<{ text: string; kind: ToastKind }>).detail;
      const id = nextId;
      nextId += 1;
      setToasts((current) => [...current, { id, text: detail.text, kind: detail.kind }]);
      // Errors stay a bit longer so there is time to read them.
      const ms = detail.kind === "error" ? 8000 : 5000;
      setTimeout(() => {
        setToasts((current) => current.filter((t) => t.id !== id));
      }, ms);
    }
    window.addEventListener(EVENT_NAME, onToast);
    return () => window.removeEventListener(EVENT_NAME, onToast);
  }, []);

  function dismiss(id: number) {
    setToasts(toasts.filter((t) => t.id !== id));
  }

  return (
    <div aria-live="polite" className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-96 max-w-[calc(100vw-2rem)] flex-col gap-2">
      {toasts.map((t) => (
        <div
          key={t.id}
          role={t.kind === "error" ? "alert" : "status"}
          className={`toast-in pointer-events-auto flex items-start gap-2 rounded-lg border bg-white px-3 py-2.5 text-sm shadow-lg ${
            t.kind === "error" ? "border-red-200" : "border-emerald-200"
          }`}
        >
          <span className={`font-bold ${t.kind === "error" ? "text-hard" : "text-ok"}`}>{t.kind === "error" ? "!" : "✓"}</span>
          <span className="flex-1 text-gray-800">{t.text}</span>
          <button onClick={() => dismiss(t.id)} className="leading-none text-gray-400 hover:text-gray-700" aria-label="Dismiss">
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
