// Small building blocks used across the app (plain Tailwind, no UI library).
import type { ReactNode } from "react";

type ButtonProps = {
  children: ReactNode;
  onClick?: () => void;
  type?: "button" | "submit";
  variant?: "primary" | "secondary" | "danger" | "ghost";
  disabled?: boolean;
  small?: boolean;
  title?: string;
};

export function Button(props: ButtonProps) {
  const variant = props.variant ?? "primary";
  let colors = "bg-indigo-600 text-white hover:bg-indigo-700";
  if (variant === "secondary") colors = "border border-gray-300 bg-white text-gray-800 hover:bg-gray-50";
  if (variant === "danger") colors = "bg-red-600 text-white hover:bg-red-700";
  if (variant === "ghost") colors = "text-indigo-700 hover:bg-indigo-50";
  const size = props.small ? "px-2 py-1 text-xs" : "px-3 py-1.5 text-sm";
  return (
    <button
      type={props.type ?? "button"}
      onClick={props.onClick}
      disabled={props.disabled}
      title={props.title}
      className={`${colors} ${size} rounded-md font-medium disabled:cursor-not-allowed disabled:opacity-50`}
    >
      {props.children}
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

export function SeverityBadge(props: { severity: "HARD" | "SOFT" | "INFO" }) {
  let colors = "bg-gray-100 text-gray-700";
  if (props.severity === "HARD") colors = "bg-red-100 text-red-800";
  if (props.severity === "SOFT") colors = "bg-amber-100 text-amber-800";
  if (props.severity === "INFO") colors = "bg-sky-100 text-sky-800";
  return <span className={`${colors} rounded px-1.5 py-0.5 text-xs font-semibold`}>{props.severity}</span>;
}

export function Card(props: { children: ReactNode; className?: string }) {
  return <div className={`rounded-lg border border-gray-200 bg-white p-4 ${props.className ?? ""}`}>{props.children}</div>;
}

export function ErrorText(props: { message: string | null }) {
  if (!props.message) return null;
  return <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{props.message}</p>;
}
