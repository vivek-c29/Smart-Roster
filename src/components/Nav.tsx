"use client";
// Top navigation bar. Client component because it highlights the current page and shows
// a small spinner on the link you just clicked until the new page starts showing.
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { Spinner } from "./ui";

const LINKS = [
  { href: "/", label: "Dashboard" },
  { href: "/roster", label: "Roster" },
  { href: "/changes", label: "Changes (what-if)" },
  { href: "/risk", label: "Risk" },
  { href: "/fairness", label: "Fairness" },
  { href: "/copilot", label: "AI copilot" },
  { href: "/setup", label: "Setup" },
];

/** Must sit inside a <Link>: useLinkStatus reports whether THAT link's navigation is pending. */
function PendingSpinner() {
  const { pending } = useLinkStatus();
  // Always rendered with a fixed width, only the opacity changes, so the nav doesn't jump.
  return (
    <span className={`inline-flex w-3.5 transition-opacity ${pending ? "opacity-100" : "opacity-0"}`}>
      <Spinner className="h-3 w-3" />
    </span>
  );
}

export function Nav() {
  const pathname = usePathname();
  return (
    <header className="sticky top-0 z-30 border-b border-gray-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2.5">
        <Link href="/" className="flex items-center gap-2 text-lg font-semibold text-indigo-700">
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-indigo-600 text-sm text-white">SR</span>
          Smart Roster
        </Link>
        <nav className="flex flex-wrap gap-1">
          {LINKS.map((link) => {
            const active = link.href === "/" ? pathname === "/" : pathname.startsWith(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                  active
                    ? "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200"
                    : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                }`}
              >
                {link.label}
                <PendingSpinner />
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
