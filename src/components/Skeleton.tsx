// Grey placeholder blocks shown by the loading.tsx files while a page reads the database.
// They roughly match the shape of the real page, so the switch feels instant.

/** One grey pulsing bar. Pass Tailwind sizes, e.g. "h-6 w-48". */
export function Bone(props: { className: string }) {
  return <div className={`animate-pulse rounded-md bg-gray-200 ${props.className}`} />;
}

type Props = {
  /** How many stat cards to show in the top row (0 = none). */
  stats?: number;
  /** "table" = a big grid (roster), "cards" = a couple of panels. */
  body?: "table" | "cards";
};

export function PageSkeleton(props: Props) {
  const stats = props.stats ?? 0;
  const statItems: number[] = [];
  for (let i = 0; i < stats; i++) statItems.push(i);
  const rows: number[] = [];
  for (let i = 0; i < 10; i++) rows.push(i);

  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading">
      <div className="flex items-center gap-4">
        <Bone className="h-8 w-64" />
        <Bone className="h-8 w-40" />
      </div>

      {stats > 0 && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {statItems.map((i) => (
            <div key={i} className="space-y-2 rounded-lg border border-gray-200 bg-white p-4">
              <Bone className="h-8 w-20" />
              <Bone className="h-4 w-40" />
            </div>
          ))}
        </div>
      )}

      {props.body === "table" ? (
        <div className="space-y-2 rounded-lg border border-gray-200 bg-white p-4">
          {rows.map((i) => (
            <Bone key={i} className="h-6 w-full" />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-3 rounded-lg border border-gray-200 bg-white p-4">
            <Bone className="h-5 w-40" />
            <Bone className="h-4 w-full" />
            <Bone className="h-4 w-5/6" />
            <Bone className="h-4 w-2/3" />
          </div>
          <div className="space-y-3 rounded-lg border border-gray-200 bg-white p-4">
            <Bone className="h-5 w-40" />
            <Bone className="h-4 w-full" />
            <Bone className="h-4 w-3/4" />
          </div>
        </div>
      )}
    </div>
  );
}
