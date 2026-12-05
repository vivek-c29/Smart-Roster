"use client";
// Month selector. Changing it reloads the current page with ?month=YYYY-MM in the URL.
import { useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Spinner } from "./ui";

export function MonthPicker(props: { month: string }) {
  const router = useRouter();
  const pathname = usePathname();
  // pending is true while the page for the new month is loading.
  const [pending, startTransition] = useTransition();
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="font-medium text-gray-700">Month</span>
      <input
        type="month"
        value={props.month}
        onChange={(e) => {
          const value = e.target.value;
          if (value) startTransition(() => router.push(`${pathname}?month=${value}`));
        }}
        className="rounded-md border border-gray-300 bg-white px-2 py-1 shadow-sm"
      />
      {pending && <Spinner className="text-indigo-600" />}
    </label>
  );
}
