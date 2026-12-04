"use client";
// One setup screen: search box + table + add/edit dialog + delete.
// After any save, the server repairs saved rosters; we show what changed, then reload the data.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { EntityForm } from "./EntityForm";
import { EntityTable } from "./EntityTable";
import { Button, ErrorText, Modal } from "./ui";
import { callApi } from "@/lib/client-api";
import { findEntity, type EntityKey, type FormValues, type OptionLists, type SetupRow } from "@/lib/setup-config";
import type { RepairReport } from "@/lib/roster-service";

type Props = { entityKey: EntityKey; rows: SetupRow[]; options: OptionLists };

export function SetupManager(props: Props) {
  // The server passes only the entity's key; the field/column config is looked up here.
  const def = findEntity(props.entityKey);
  const router = useRouter();
  const [editing, setEditing] = useState<SetupRow | "new" | null>(null);
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!def) return null;

  function describeRepairs(repairs: RepairReport[]): string {
    if (repairs.length === 0) return "Saved.";
    const parts = repairs.map(
      (r) => `${r.month}: ${r.changedDays} day(s) re-planned, ${r.hardConflicts} HARD conflict(s) remaining`,
    );
    return `Saved. Rosters repaired automatically - ${parts.join("; ")}.`;
  }

  async function handleSubmit(values: FormValues) {
    const url = editing === "new" || editing === null ? `/api/setup/${def!.key}` : `/api/setup/${def!.key}/${editing.id}`;
    const method = editing === "new" ? "POST" : "PUT";
    const result = await callApi<{ repairs: RepairReport[] }>(url, method, { values });
    setEditing(null);
    setMessage(describeRepairs(result.repairs));
    router.refresh(); // re-run the server page so the table shows fresh data
  }

  async function handleDelete(row: SetupRow) {
    const name = Object.values(row.display)[0];
    if (!window.confirm(`Delete ${def!.singular} "${name}"?`)) return;
    setError(null);
    try {
      const result = await callApi<{ repairs: RepairReport[] }>(`/api/setup/${def!.key}/${row.id}`, "DELETE");
      setMessage(describeRepairs(result.repairs).replace("Saved.", "Deleted."));
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed.");
    }
  }

  // Simple text search over the displayed values.
  const needle = search.trim().toLowerCase();
  const visibleRows = props.rows.filter((row) => {
    if (needle === "") return true;
    return Object.values(row.display).join(" ").toLowerCase().includes(needle);
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={`Search ${def.title.toLowerCase()}...`}
          className="w-64 rounded-md border border-gray-300 px-2 py-1.5 text-sm"
        />
        <span className="text-sm text-gray-500">{visibleRows.length} shown</span>
        <div className="ml-auto">
          <Button onClick={() => setEditing("new")}>+ Add {def.singular}</Button>
        </div>
      </div>

      {message && (
        <p className="flex justify-between rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          {message}
          <button onClick={() => setMessage(null)} className="ml-4 text-emerald-600">×</button>
        </p>
      )}
      <ErrorText message={error} />

      <EntityTable columns={def.columns} rows={visibleRows} onEdit={(row) => setEditing(row)} onDelete={handleDelete} />

      {editing !== null && (
        <Modal
          title={editing === "new" ? `Add ${def.singular}` : `Edit ${def.singular}`}
          onClose={() => setEditing(null)}
        >
          <EntityForm
            def={def}
            options={props.options}
            initialValues={editing === "new" ? null : editing.values}
            onSubmit={handleSubmit}
            onCancel={() => setEditing(null)}
          />
        </Modal>
      )}
    </div>
  );
}
