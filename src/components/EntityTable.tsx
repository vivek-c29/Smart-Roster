// Generic table: one column per entry in the entity's config, with Edit and Delete buttons.
import { Button } from "./ui";
import type { ColumnDef, SetupRow } from "@/lib/setup-config";

type Props = {
  columns: ColumnDef[];
  rows: SetupRow[];
  onEdit: (row: SetupRow) => void;
  onDelete: (row: SetupRow) => void;
};

export function EntityTable(props: Props) {
  if (props.rows.length === 0) {
    return <p className="rounded-md border border-dashed p-6 text-center text-sm text-gray-500">Nothing here yet.</p>;
  }
  return (
    <div className="overflow-x-auto rounded-lg border border-gray-200">
      <table className="w-full text-sm">
        <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
          <tr>
            {props.columns.map((col) => (
              <th key={col.name} className="px-3 py-2 font-semibold">
                {col.label}
              </th>
            ))}
            <th className="px-3 py-2" />
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {props.rows.map((row) => (
            <tr key={row.id} className="hover:bg-gray-50">
              {props.columns.map((col) => (
                <td key={col.name} className="max-w-md px-3 py-2 align-top">
                  {row.display[col.name]}
                </td>
              ))}
              <td className="whitespace-nowrap px-3 py-2 text-right">
                <Button variant="ghost" small onClick={() => props.onEdit(row)}>
                  Edit
                </Button>
                <Button variant="ghost" small onClick={() => props.onDelete(row)}>
                  <span className="text-red-600">Delete</span>
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
