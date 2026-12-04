// Temporary home page: proves the app can read the database end to end.
// It will be replaced by the real dashboard in Phase 3.
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic"; // always read live data

export default async function Home() {
  const [pods, employees, brands, brandProcesses] = await Promise.all([
    prisma.pod.count(),
    prisma.employee.count(),
    prisma.brand.count(),
    prisma.brandProcess.count(),
  ]);

  const stats = [
    { label: "Pods", value: pods },
    { label: "Employees", value: employees },
    { label: "Brands", value: brands },
    { label: "Brand-processes", value: brandProcesses },
  ];

  return (
    <main className="mx-auto max-w-3xl p-10">
      <h1 className="text-3xl font-semibold">Smart Roster</h1>
      <p className="mt-2 text-gray-600">Setup check: connected to the database.</p>
      <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-lg border p-4">
            <div className="text-2xl font-semibold">{s.value}</div>
            <div className="text-sm text-gray-600">{s.label}</div>
          </div>
        ))}
      </div>
    </main>
  );
}
