// The list of setup sections, shown on every setup page.
import Link from "next/link";
import { ENTITIES } from "@/lib/setup-config";

export function SetupTabs(props: { current: string | null }) {
  return (
    <div className="mb-6 flex flex-wrap gap-1 border-b border-gray-200 pb-2">
      {ENTITIES.map((entity) => (
        <Link
          key={entity.key}
          href={`/setup/${entity.key}`}
          className={`rounded-md px-3 py-1.5 text-sm ${
            props.current === entity.key ? "bg-indigo-600 text-white" : "text-gray-700 hover:bg-gray-100"
          }`}
        >
          {entity.title}
        </Link>
      ))}
    </div>
  );
}
