// Shared types for the scheduling engine. The UI and API reuse these.
// Plain data only: no Prisma, React or Next.js types here (golden rule 1).

// ---------- Basic values ----------

/** "YYYY-MM-DD" */
export type DateStr = string;
/** "YYYY-MM" */
export type MonthStr = string;

export type DayStatus = "WORK" | "WEEKLY_OFF" | "LEAVE" | "HOLIDAY" | "COMP_OFF";
export type AssignmentRole = "PRIMARY" | "BACKUP";
export type LeaveType = "PLANNED" | "SICK" | "COMP_OFF";
export type LeaveStatus = "APPROVED" | "PENDING" | "REJECTED";

// ---------- Master data (mirrors the database tables) ----------

export type Pod = { id: string; name: string };

export type Employee = {
  id: string;
  code: string;
  name: string;
  podId: string;
  isPodLead: boolean;
  maxDailyLoad: number;
  preferredOffDays: number[]; // 0 = Sunday ... 6 = Saturday
  active: boolean;
};

export type Process = { id: string; code: string; name: string };

export type Brand = { id: string; name: string; podId: string; active: boolean };

export type BrandProcess = {
  id: string;
  brandId: string;
  processId: string;
  operatingWeekdays: number[];
  openOnHolidays: boolean;
  minStaff: number;
};

export type CoverageOverride = {
  id: string;
  brandProcessId: string;
  date: DateStr | null;
  weekday: number | null;
  minStaff: number;
};

export type Assignment = {
  id: string;
  employeeId: string;
  brandProcessId: string;
  role: AssignmentRole;
};

export type Holiday = { date: DateStr; name: string };

export type Leave = {
  id: string;
  employeeId: string;
  startDate: DateStr;
  endDate: DateStr;
  type: LeaveType;
  status: LeaveStatus;
};

/** Company-wide roster rules (one row in the database, edited on the Setup page). */
export type RosterRules = {
  maxConsecutiveWorkDays: number; // HARD: at most this many working days in a row (default 10)
};

/** Everything the engine needs to plan one month. */
export type EngineInput = {
  month: MonthStr;
  pods: Pod[];
  employees: Employee[];
  processes: Process[];
  brands: Brand[];
  brandProcesses: BrandProcess[];
  overrides: CoverageOverride[];
  assignments: Assignment[];
  holidays: Holiday[];
  leaves: Leave[];
  rules: RosterRules;
  // The previous month's saved roster for the ~31 days before this month (cross-month continuity).
  // Empty or missing when the previous month has not been generated.
  previousEntries?: RosterEntry[];
};

// ---------- Roster (engine output) ----------

/** One brand-process an employee covers on a working day. */
export type RosterTask = { brandProcessId: string; isBackupCover: boolean };

/** What one employee does on one day, and why. */
export type RosterEntry = {
  employeeId: string;
  date: DateStr;
  status: DayStatus;
  reason: string; // plain-English explanation (USP: explainable roster)
  locked: boolean; // set by a manual edit; repair never changes a locked entry
  tasks: RosterTask[];
};

// ---------- Conflicts (validator output) ----------

export type Severity = "HARD" | "SOFT" | "INFO";

export type ConflictType =
  | "COVERAGE_GAP" // required, nobody covering
  | "UNDERSTAFFED" // required, some cover but below minimum
  | "OVERLOAD" // more brand-processes than the employee's daily limit
  | "WORKING_ON_LEAVE" // rostered to work on an approved leave day
  | "NOT_TRAINED" // covering a brand-process they are not assigned to
  | "NO_WEEKLY_OFF" // a full week without a rest day
  | "PREFERENCE_OVERRIDDEN" // weekly off moved away from the preferred day
  | "HOLIDAY_WORKED" // worked a public holiday (earns a comp-off)
  | "PENDING_LEAVE" // a pending leave request falls on a working day
  | "COMP_OFF_CARRIED" // a comp-off earned last month that has not been taken yet
  | "TOO_MANY_DAYS_IN_A_ROW"; // more working days in a row than the rules allow

export type SuggestionKind =
  | "ASSIGN_BACKUP" // a trained, working colleague can take this
  | "MOVE_WEEKLY_OFF" // a trained colleague is on weekly off that day; move it
  | "TRAIN_BACKUP" // nobody is trained; cross-train this person
  | "MANAGER_DECISION"; // needs a human (overtime, client agreement...)

export type Suggestion = {
  kind: SuggestionKind;
  text: string;
  employeeId?: string;
  date?: DateStr;
  brandProcessId?: string;
};

export type Conflict = {
  id: string;
  severity: Severity;
  type: ConflictType;
  date?: DateStr;
  brandProcessId?: string;
  employeeIds: string[];
  message: string;
  suggestions: Suggestion[];
};

export type RosterResult = { entries: RosterEntry[]; conflicts: Conflict[] };

// ---------- Manual edits ----------

/** A manager's change to one employee-day. The entry becomes locked. */
export type ManualEdit = {
  employeeId: string;
  date: DateStr;
  status: DayStatus;
  tasks?: RosterTask[]; // for WORK; defaults to the employee's own duties that day
};

// ---------- Change preview (what-if) ----------

export type ChangePreview = {
  before: Conflict[];
  after: Conflict[];
  newConflicts: Conflict[]; // in "after" but not "before"
  resolvedConflicts: Conflict[]; // in "before" but not "after"
  changedEntries: { before: RosterEntry; after: RosterEntry }[];
  entries: RosterEntry[]; // the full repaired roster
};

// ---------- Risk report ----------

export type RiskLevel = "HIGH" | "MEDIUM" | "LOW";

export type RiskItem = {
  brandProcessId: string;
  level: RiskLevel;
  primaryIds: string[];
  backupIds: string[];
  reason: string;
  crossTrainIds: string[]; // suggested people to train as backup
};

/** "If this person is away, what breaks?" (requirement D5: one person, gaps across brands). */
export type EmployeeImpact = {
  employeeId: string;
  breaksBpIds: string[]; // brand-processes left short if this person is away
  brandCount: number; // how many different brands that touches
  reason: string;
};
