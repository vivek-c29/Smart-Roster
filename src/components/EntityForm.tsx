"use client";
// Generic form: draws one input per field in the entity's config (src/lib/setup-config.ts).
// "use client" means this component runs in the browser (it has state and click handlers).
import { useState } from "react";
import { Button, ErrorText } from "./ui";
import { WEEKDAY_NAMES } from "@/lib/labels";
import type { EntityDef, FieldDef, FormValue, FormValues, OptionLists } from "@/lib/setup-config";

type Props = {
  def: EntityDef;
  options: OptionLists;
  initialValues: FormValues | null; // null = create a new record
  onSubmit: (values: FormValues) => Promise<void>;
  onCancel: () => void;
};

/** Start values: the record being edited, or each field's default. */
function startValues(def: EntityDef, initial: FormValues | null): FormValues {
  const values: FormValues = {};
  for (const field of def.fields) {
    if (initial && initial[field.name] !== undefined) values[field.name] = initial[field.name];
    else if (field.defaultValue !== undefined) values[field.name] = field.defaultValue;
    else values[field.name] = field.type === "checkbox" ? false : field.type === "weekdays" ? [] : "";
  }
  return values;
}

// The three calendar presets from the brief.
const PRESETS: { label: string; weekdays: number[]; openOnHolidays: boolean }[] = [
  { label: "365-day", weekdays: [0, 1, 2, 3, 4, 5, 6], openOnHolidays: true },
  { label: "Every day except holidays", weekdays: [0, 1, 2, 3, 4, 5, 6], openOnHolidays: false },
  { label: "Sundays & holidays off", weekdays: [1, 2, 3, 4, 5, 6], openOnHolidays: false },
];

export function EntityForm(props: Props) {
  const [values, setValues] = useState<FormValues>(startValues(props.def, props.initialValues));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function setValue(name: string, value: FormValue) {
    setValues({ ...values, [name]: value });
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault(); // stop the browser's normal page-reloading form submit
    if (saving) return; // no double submit
    setSaving(true);
    setError(null);
    try {
      await props.onSubmit(values);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed.");
    } finally {
      setSaving(false);
    }
  }

  function renderInput(field: FieldDef) {
    const value = values[field.name];
    const inputClass = "w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm";

    if (field.type === "checkbox") {
      return (
        <input
          type="checkbox"
          checked={value === true}
          onChange={(e) => setValue(field.name, e.target.checked)}
          className="h-4 w-4"
        />
      );
    }

    if (field.type === "select") {
      const choices = field.options ?? (field.optionsFrom ? props.options[field.optionsFrom] : []);
      return (
        <select
          value={value === null || value === undefined ? "" : String(value)}
          onChange={(e) => setValue(field.name, e.target.value)}
          className={inputClass}
        >
          <option value="">{field.required ? "Choose..." : "(none)"}</option>
          {choices.map((choice) => (
            <option key={choice.value} value={choice.value}>
              {choice.label}
            </option>
          ))}
        </select>
      );
    }

    if (field.type === "weekdays") {
      const selected: number[] = Array.isArray(value) ? value : [];
      function toggle(day: number) {
        if (selected.includes(day)) setValue(field.name, selected.filter((d) => d !== day));
        else setValue(field.name, [...selected, day].sort());
      }
      return (
        <div>
          {field.calendarPresets && (
            <div className="mb-2 flex flex-wrap gap-1">
              {PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() =>
                    setValues({ ...values, [field.name]: preset.weekdays, openOnHolidays: preset.openOnHolidays })
                  }
                  className="rounded border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-xs text-indigo-800 hover:bg-indigo-100"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-1">
            {WEEKDAY_NAMES.map((name, day) => (
              <button
                key={name}
                type="button"
                onClick={() => toggle(day)}
                className={`rounded px-2 py-1 text-xs font-medium ${
                  selected.includes(day) ? "bg-indigo-600 text-white" : "bg-gray-100 text-gray-700"
                }`}
              >
                {name}
              </button>
            ))}
          </div>
        </div>
      );
    }

    return (
      <input
        type={field.type === "number" ? "number" : field.type === "date" ? "date" : "text"}
        value={value === null || value === undefined ? "" : String(value)}
        onChange={(e) => setValue(field.name, field.type === "number" ? Number(e.target.value) : e.target.value)}
        className={inputClass}
      />
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {props.def.fields.map((field) => (
        <label key={field.name} className="block">
          <span className="mb-1 block text-sm font-medium text-gray-700">
            {field.label}
            {field.required && <span className="text-red-600"> *</span>}
          </span>
          {renderInput(field)}
          {field.help && <span className="mt-1 block text-xs text-gray-500">{field.help}</span>}
        </label>
      ))}
      <ErrorText message={error} />
      <div className="flex justify-end gap-2">
        <Button variant="secondary" disabled={saving} onClick={props.onCancel}>
          Cancel
        </Button>
        <Button type="submit" busy={saving} busyLabel="Saving…">
          Save
        </Button>
      </div>
    </form>
  );
}
