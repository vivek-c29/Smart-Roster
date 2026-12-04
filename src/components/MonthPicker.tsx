"use client";
// Month selector. Changing it reloads the current page with ?month=YYYY-MM in the URL.
import { usePathname, useRouter } from "next/navigation";

export function MonthPicker(props: { month: string }) {
  const router = useRouter();
  const pathname = usePathname();
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="font-medium text-gray-700">Month</span>
      <input
        type="month"
        value={props.month}
        onChange={(e) => {
          if (e.target.value) router.push(`${pathname}?month=${e.target.value}`);
        }}
        className="rounded-md border border-gray-300 px-2 py-1"
      />
    </label>
  );
}
