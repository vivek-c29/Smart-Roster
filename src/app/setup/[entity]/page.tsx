// /setup/:entity - table + forms for one kind of record (employees, brands, rules...).
// Server Component: it reads the database, then hands plain data to the SetupManager client component.
import { notFound } from "next/navigation";
import { findEntity } from "@/lib/setup-config";
import { loadOptionLists, loadSetupRows } from "@/lib/setup-server";
import { SetupManager } from "@/components/SetupManager";
import { SetupTabs } from "@/components/SetupTabs";
import { PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function SetupEntityPage(props: PageProps<"/setup/[entity]">) {
  const { entity } = await props.params;
  const def = findEntity(entity);
  if (!def) notFound();

  const [rows, options] = await Promise.all([loadSetupRows(def.key), loadOptionLists()]);

  return (
    <div className="space-y-4">
      <PageHeader title={def.title} description={def.description} />
      <SetupTabs current={def.key} />
      <SetupManager entityKey={def.key} rows={rows} options={options} />
    </div>
  );
}
