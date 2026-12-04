// Describes every setup entity ONCE: its form fields and its table columns.
// The generic EntityTable / EntityForm components read this, so adding a field to a form
// is a one-line change here instead of a new page.
// No database code here: client components import this file too.

export type EntityKey =
  | "pods"
  | "employees"
  | "processes"
  | "brands"
  | "brand-processes"
  | "overrides"
  | "assignments"
  | "holidays"
  | "leaves";

export type FieldType = "text" | "number" | "checkbox" | "select" | "weekdays" | "date";

/** Where a select field gets its choices from (filled in on the server). */
export type OptionSource = "pods" | "employees" | "brands" | "processes" | "brandProcesses";

export type Option = { value: string; label: string };
export type OptionLists = Record<OptionSource, Option[]>;

/** A value in a form: text, number, yes/no, list of weekdays, or empty. */
export type FormValue = string | number | boolean | number[] | null;
export type FormValues = Record<string, FormValue>;

export type FieldDef = {
  name: string;
  label: string;
  type: FieldType;
  required?: boolean;
  help?: string;
  defaultValue?: FormValue;
  optionsFrom?: OptionSource; // for selects filled from the database
  options?: Option[]; // for selects with fixed choices
  calendarPresets?: boolean; // weekdays field: show the brief's 3 calendar presets as buttons
};

export type ColumnDef = { name: string; label: string };

export type EntityDef = {
  key: EntityKey;
  title: string; // "Employees"
  singular: string; // "employee"
  description: string;
  fields: FieldDef[];
  columns: ColumnDef[];
};

/** One table row: raw values (to fill the edit form) and display text (for the table). */
export type SetupRow = { id: string; values: FormValues; display: Record<string, string> };

const WEEKDAY_OPTIONS: Option[] = [
  { value: "0", label: "Sunday" },
  { value: "1", label: "Monday" },
  { value: "2", label: "Tuesday" },
  { value: "3", label: "Wednesday" },
  { value: "4", label: "Thursday" },
  { value: "5", label: "Friday" },
  { value: "6", label: "Saturday" },
];

export const ENTITIES: EntityDef[] = [
  {
    key: "pods",
    title: "Pods",
    singular: "pod",
    description: "Small teams. Each pod owns brands; its lead is the employee marked as pod lead.",
    fields: [{ name: "name", label: "Name", type: "text", required: true }],
    columns: [
      { name: "name", label: "Name" },
      { name: "lead", label: "Pod lead" },
      { name: "employees", label: "Employees" },
      { name: "brands", label: "Brands" },
    ],
  },
  {
    key: "employees",
    title: "Employees",
    singular: "employee",
    description: "Support staff. Preferred off days are a SOFT preference; the daily load limit is HARD.",
    fields: [
      { name: "code", label: "Code", type: "text", required: true, help: "Short id, e.g. A12" },
      { name: "name", label: "Name", type: "text", required: true },
      { name: "podId", label: "Pod", type: "select", optionsFrom: "pods", required: true },
      { name: "isPodLead", label: "Pod lead", type: "checkbox", defaultValue: false },
      {
        name: "maxDailyLoad",
        label: "Max brand-processes per day",
        type: "number",
        required: true,
        defaultValue: 3,
      },
      { name: "preferredOffDays", label: "Preferred weekly off", type: "weekdays", defaultValue: [] },
      { name: "active", label: "Active", type: "checkbox", defaultValue: true },
    ],
    columns: [
      { name: "code", label: "Code" },
      { name: "name", label: "Name" },
      { name: "pod", label: "Pod" },
      { name: "maxDailyLoad", label: "Max load" },
      { name: "preferredOffDays", label: "Prefers off" },
      { name: "assignments", label: "Assignments" },
      { name: "active", label: "Active" },
    ],
  },
  {
    key: "processes",
    title: "Processes",
    singular: "process",
    description: "Types of work, e.g. CS (Customer Support), ACC, NDR, Retention.",
    fields: [
      { name: "code", label: "Code", type: "text", required: true, help: "Short, e.g. CS" },
      { name: "name", label: "Name", type: "text", required: true },
    ],
    columns: [
      { name: "code", label: "Code" },
      { name: "name", label: "Name" },
      { name: "brands", label: "Used by brands" },
    ],
  },
  {
    key: "brands",
    title: "Brands",
    singular: "brand",
    description: "Client brands. Each belongs to one pod. Inactive brands need no coverage.",
    fields: [
      { name: "name", label: "Name", type: "text", required: true },
      { name: "podId", label: "Pod", type: "select", optionsFrom: "pods", required: true },
      { name: "active", label: "Active", type: "checkbox", defaultValue: true },
    ],
    columns: [
      { name: "name", label: "Name" },
      { name: "pod", label: "Pod" },
      { name: "processes", label: "Processes" },
      { name: "people", label: "People" },
      { name: "active", label: "Active" },
    ],
  },
  {
    key: "brand-processes",
    title: "Brand rules",
    singular: "brand-process rule",
    description:
      "One process run for one brand, with its own operating calendar and minimum staff (HARD). " +
      "Two processes of the same brand can have different calendars.",
    fields: [
      { name: "brandId", label: "Brand", type: "select", optionsFrom: "brands", required: true },
      { name: "processId", label: "Process", type: "select", optionsFrom: "processes", required: true },
      {
        name: "operatingWeekdays",
        label: "Operating days",
        type: "weekdays",
        calendarPresets: true,
        defaultValue: [1, 2, 3, 4, 5, 6],
      },
      { name: "openOnHolidays", label: "Open on public holidays", type: "checkbox", defaultValue: false },
      { name: "minStaff", label: "Minimum staff", type: "number", required: true, defaultValue: 1 },
    ],
    columns: [
      { name: "brand", label: "Brand" },
      { name: "process", label: "Process" },
      { name: "calendar", label: "Calendar" },
      { name: "minStaff", label: "Min staff" },
      { name: "overrides", label: "Overrides" },
      { name: "people", label: "Primary / backup" },
    ],
  },
  {
    key: "overrides",
    title: "Staffing overrides",
    singular: "staffing override",
    description:
      "A different minimum staff on one date, or on every given weekday. A date override wins over a weekday one.",
    fields: [
      {
        name: "brandProcessId",
        label: "Brand-process",
        type: "select",
        optionsFrom: "brandProcesses",
        required: true,
      },
      { name: "date", label: "Date (one day)", type: "date", help: "Fill in a date OR a weekday" },
      { name: "weekday", label: "Every weekday", type: "select", options: WEEKDAY_OPTIONS },
      { name: "minStaff", label: "Minimum staff", type: "number", required: true, defaultValue: 2 },
      { name: "note", label: "Note", type: "text" },
    ],
    columns: [
      { name: "brandProcess", label: "Brand-process" },
      { name: "when", label: "When" },
      { name: "minStaff", label: "Min staff" },
      { name: "note", label: "Note" },
    ],
  },
  {
    key: "assignments",
    title: "Assignments",
    singular: "assignment",
    description:
      "Who covers what. PRIMARY normally handles the brand-process; BACKUP is trained to cover when needed.",
    fields: [
      { name: "employeeId", label: "Employee", type: "select", optionsFrom: "employees", required: true },
      {
        name: "brandProcessId",
        label: "Brand-process",
        type: "select",
        optionsFrom: "brandProcesses",
        required: true,
      },
      {
        name: "role",
        label: "Role",
        type: "select",
        required: true,
        defaultValue: "PRIMARY",
        options: [
          { value: "PRIMARY", label: "Primary" },
          { value: "BACKUP", label: "Backup" },
        ],
      },
    ],
    columns: [
      { name: "employee", label: "Employee" },
      { name: "brandProcess", label: "Brand-process" },
      { name: "role", label: "Role" },
      { name: "pod", label: "Employee pod" },
    ],
  },
  {
    key: "holidays",
    title: "Public holidays",
    singular: "holiday",
    description: "Company-wide. Processes closed on holidays need no cover; open ones earn a comp-off.",
    fields: [
      { name: "date", label: "Date", type: "date", required: true },
      { name: "name", label: "Name", type: "text", required: true },
    ],
    columns: [
      { name: "date", label: "Date" },
      { name: "name", label: "Name" },
    ],
  },
  {
    key: "leaves",
    title: "Leaves",
    singular: "leave",
    description:
      "Approved leave and comp-offs are HARD. Pending leave is only flagged. " +
      "To see the impact before saving, use the Changes page (what-if).",
    fields: [
      { name: "employeeId", label: "Employee", type: "select", optionsFrom: "employees", required: true },
      { name: "startDate", label: "From", type: "date", required: true },
      { name: "endDate", label: "To (inclusive)", type: "date", required: true },
      {
        name: "type",
        label: "Type",
        type: "select",
        required: true,
        defaultValue: "PLANNED",
        options: [
          { value: "PLANNED", label: "Planned" },
          { value: "SICK", label: "Sick" },
          { value: "COMP_OFF", label: "Comp-off" },
        ],
      },
      {
        name: "status",
        label: "Status",
        type: "select",
        required: true,
        defaultValue: "APPROVED",
        options: [
          { value: "APPROVED", label: "Approved" },
          { value: "PENDING", label: "Pending" },
          { value: "REJECTED", label: "Rejected" },
        ],
      },
      { name: "note", label: "Note", type: "text" },
    ],
    columns: [
      { name: "employee", label: "Employee" },
      { name: "dates", label: "Dates" },
      { name: "type", label: "Type" },
      { name: "status", label: "Status" },
      { name: "note", label: "Note" },
    ],
  },
];

export function findEntity(key: string): EntityDef | null {
  for (const entity of ENTITIES) {
    if (entity.key === key) return entity;
  }
  return null;
}
