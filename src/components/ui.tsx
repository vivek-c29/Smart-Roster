// Small building blocks used across the app (plain Tailwind, no UI library).
// Status colours (red = HARD/gap, amber = SOFT, green = covered, ...) are defined once in
// globals.css and used here, so every page shows the same meaning with the same colour.
import type { ReactNode } from "react";

/** A small spinning circle, shown inside buttons while a request is running. */
export function Spinner(props: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-r-transparent ${props.className ?? ""}`}
    />
  );
}

type ButtonProps = {
  children: ReactNode;
  onClick?: () => void;
  type?: "button" | "submit";
  variant?: "primary" | "secondary" | "danger" | "ghost";
  disabled?: boolean;
  small?: boolean;
  title?: string;
  /** While true the button shows a spinner and busyLabel, and cannot be clicked again. */
  busy?: boolean;
  busyLabel?: string;
};

export function Button(props: ButtonProps) {
  const variant = props.variant ?? "primary";
  let colors = "bg-indigo-600 text-white shadow-sm hover:bg-indigo-700";
  if (variant === "secondary") colors = "border border-gray-300 bg-white text-gray-800 shadow-sm hover:bg-gray-50";
  if (variant === "danger") colors = "bg-red-600 text-white shadow-sm hover:bg-red-700";
  if (variant === "ghost") colors = "text-indigo-700 hover:bg-indigo-50";
  const size = props.small ? "px-2 py-1 text-xs" : "px-3 py-1.5 text-sm";
  const busy = props.busy === true;
  return (
    <button
      type={props.type ?? "button"}
      onClick={props.onClick}
      disabled={props.disabled || busy}
      title={props.title}
      aria-busy={busy}
      className={`${colors} ${size} inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60`}
    >
      {busy && <Spinner />}
      {busy && props.busyLabel ? props.busyLabel : props.children}
    </button>
  );
}

/** A centred dialog over a dimmed page. */
export function Modal(props: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-black/40 p-4 pt-16">
      <div className={`w-full ${props.wide ? "max-w-3xl" : "max-w-lg"} rounded-lg bg-white shadow-xl`}>
        <div className="flex items-center justify-between border-b px-5 py-3">
          <h2 className="text-lg font-semibold">{props.title}</h2>
          <button onClick={props.onClose} className="text-2xl leading-none text-gray-400 hover:text-gray-700">
            ×
          </button>
        </div>
        <div className="p-5">{props.children}</div>
      </div>
    </div>
  );
}

/** The colour of a small label. Each tone has one meaning across the app. */
export type Tone = "hard" | "soft" | "ok" | "info" | "off" | "holiday" | "leave" | "neutral";

const TONE_CLASS: Record<Tone, string> = {
  hard: "bg-hard-soft text-hard",
  soft: "bg-soft-soft text-soft",
  ok: "bg-ok-soft text-ok",
  info: "bg-info-soft text-info",
  off: "bg-off-soft text-off",
  holiday: "bg-holiday-soft text-holiday",
  leave: "bg-leave-soft text-leave",
  neutral: "bg-gray-100 text-gray-700",
};

export function Badge(props: { tone: Tone; children: ReactNode }) {
  return <span className={`${TONE_CLASS[props.tone]} rounded px-1.5 py-0.5 text-xs font-semibold`}>{props.children}</span>;
}

export function SeverityBadge(props: { severity: "HARD" | "SOFT" | "INFO" }) {
  let tone: Tone = "info";
  if (props.severity === "HARD") tone = "hard";
  if (props.severity === "SOFT") tone = "soft";
  return <Badge tone={tone}>{props.severity}</Badge>;
}

export function Card(props: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-lg border border-gray-200 bg-white p-4 shadow-sm ${props.className ?? ""}`}>{props.children}</div>
  );
}

/** A big number with a label under it, for the summary row at the top of a page. */
export function StatCard(props: { value: ReactNode; label: string; tone?: Tone }) {
  let color = "text-gray-900";
  if (props.tone === "hard") color = "text-hard";
  if (props.tone === "soft") color = "text-soft";
  if (props.tone === "ok") color = "text-ok";
  if (props.tone === "info") color = "text-info";
  return (
    <Card>
      <div className={`text-3xl font-semibold tabular-nums ${color}`}>{props.value}</div>
      <div className="mt-1 text-sm text-gray-600">{props.label}</div>
    </Card>
  );
}

/** Same header on every page: title on the left, controls (month picker, buttons) next to it. */
export function PageHeader(props: { title: string; description?: ReactNode; children?: ReactNode }) {
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">{props.title}</h1>
        {props.children}
      </div>
      {props.description && <p className="max-w-3xl text-sm text-gray-600">{props.description}</p>}
    </div>
  );
}

/** A friendly box for "nothing here yet" states. */
export function EmptyState(props: { children: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-gray-300 bg-white p-8 text-center text-gray-600">
      {props.children}
    </div>
  );
}

export function ErrorText(props: { message: string | null }) {
  if (!props.message) return null;
  return <p className="rounded-md bg-hard-soft px-3 py-2 text-sm text-hard">{props.message}</p>;
}
