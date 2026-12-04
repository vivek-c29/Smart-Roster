# Architecture

## Stack and why

| Layer | Choice | Why |
|---|---|---|
| App | Next.js (App Router) + TypeScript | UI and API in one codebase, one deployment |
| UI | Tailwind + shadcn/ui | Fast, clean components (tables, dialogs, selects) |
| DB | Neon Postgres via Prisma | Central shared database, free tier, quick wake-up. Prisma schema doubles as the data-model doc. |
| Hosting | Vercel | Always-on public URL, deploys on git push |
| Tests | Vitest | Fast unit tests for the pure engine |
| AI (optional) | Claude API | Conflict explanations and copilot. The key is server-side only. |

SQLite is not an option because Vercel's filesystem isn't persistent.

## Folder layout

```
prisma/
  schema.prisma          data model
  seed.ts                sample data (32 employees, 4 pods, ~20 brands)
src/
  app/
    page.tsx             dashboard: month picker, generate, coverage health, conflicts summary
    roster/              roster grid with Group-by (company/pod/brand/process/employee)
    setup/               CRUD for employees, pods, brands, processes, assignments, rules, holidays, leaves
    risk/                single-point-of-failure report (USP)
    api/                 route handlers: roster/generate, roster/edit, changes/preview, changes/apply, ai/*
  components/            RosterGrid, ConflictPanel, EntityTable, EntityForm, WhyPopover, ...
  lib/
    db.ts                Prisma client
    load.ts              DB → engine input (EngineInput); engine output → DB
    engine/              PURE: no Prisma/React imports
      types.ts           shared types
      calendar.ts        required days and staff count per brand-process
      availability.ts    leave, comp-off, holidays per employee per day
      weeklyOff.ts       chooses weekly offs (coverage-aware, preference, fairness)
      assign.ts          assigns tasks per day, fills gaps with backups
      validate.ts        independent full check → Conflict[]
      repair.ts          minimal re-plan after a change (what-if and apply)
      risk.ts            single-point-of-failure analysis
      index.ts           generateRoster(), validateRoster(), previewChange()
      __tests__/         scenario tests
```

## Data model

The source of truth is `prisma/schema.prisma`.

```
Pod 1──* Employee              pod lead = the employee with isPodLead = true
Pod 1──* Brand                 a brand is owned by one pod
Brand 1──* BrandProcess *──1 Process
BrandProcess 1──* Assignment *──1 Employee     (role: PRIMARY | BACKUP)
BrandProcess 1──* CoverageOverride             (min staff on a date or weekday)
Employee 1──* Leave                            (PLANNED | SICK | COMP_OFF, status)
Holiday                                        (company-wide dates)
Roster 1──* RosterEntry 1──* RosterTask *──1 BrandProcess
```

Comp-off credits are **derived, not stored**: an employee earns one for every HOLIDAY date the roster
has them working. Using a comp-off is an approved `Leave` of type `COMP_OFF`.

Key fields:
- **Employee:** code, name, podId, isPodLead, maxDailyLoad (3), preferredOffDays (weekday[]), active
- **BrandProcess:** brandId, processId, operatingWeekdays (int[]), openOnHolidays (bool), minStaff (int)
- **Assignment:** employeeId, brandProcessId, role
- **Roster:** month ("YYYY-MM"), status (DRAFT | PUBLISHED), version
- **RosterEntry:** rosterId, employeeId, date, status (WORK | WEEKLY_OFF | LEAVE | HOLIDAY | COMP_OFF),
  reason (text, USP 1), locked (manual edit; repair won't change it)
- **RosterTask:** entryId, brandProcessId, isBackupCover

Conflicts are **computed, not stored**. They are always derived fresh from the current roster.

```ts
type Conflict = {
  id: string; severity: "HARD" | "SOFT" | "INFO";
  type: "COVERAGE_GAP" | "UNDERSTAFFED" | "OVERLOAD" | "WORKING_ON_LEAVE"
      | "NO_WEEKLY_OFF" | "PREFERENCE_OVERRIDDEN" | "UNFAIR_SUNDAYS" | "HOLIDAY_WORKED";
  date?: string; brandProcessId?: string; employeeIds: string[];
  message: string;            // plain English
  suggestions: Suggestion[];  // e.g. { kind: "ASSIGN_BACKUP", employeeId, score, why }
};
```

## Scheduling engine

`generateRoster(input: EngineInput, month) → { entries, conflicts }`. Deterministic: same input, same output.

1. **Calendar.** For every brand-process and date: `required = operatingWeekdays has weekday AND
   (not holiday OR openOnHolidays)`, and `needed = override ?? minStaff`.
2. **Fixed unavailability.** Approved leave and comp-off → LEAVE / COMP_OFF. Holiday → HOLIDAY, unless a
   brand-process the employee is PRIMARY on is open that day (then WORK, and a comp-off credit is noted).
3. **Weekly offs.** Most constrained employees go first (sole primaries on 7-day brand-processes).
   For each week, score every candidate day:
   `cost = 100 × uncovered required slots if this person is off (after counting available backups)
         + 10 × (not a preferred day) + 3 × (Sunday offs already given, for fairness)`.
   Pick the cheapest day and record the reason, e.g. *"Off on Tue: Sun is required for Glowify CS and
   Tue has a trained backup (Aman)."*
4. **Task assignment.** For each date and required brand-process, working primaries are assigned.
   If below `needed`, backups are ranked (same pod, trained, working, under load, lowest load) and assigned.
5. **Validate.** `validateRoster()` runs independently over the result and produces all conflicts with
   suggestions. Shortfalls that couldn't be filled become HARD `COVERAGE_GAP` / `UNDERSTAFFED` conflicts.

**Repair (changes, F4):** a change (new leave, rule edit) re-plans only the affected employees' weeks and
the affected dates, keeps locked entries, then re-validates. **What-if** runs the same repair on a copy
and returns a before/after conflict diff without saving.

## USP design

1. **Explainable roster.** Every entry carries the `reason` written at decision time. Clicking a cell shows it.
2. **What-if and one-click fix.** `POST /api/changes/preview` returns the diff. Each gap lists ranked
   backups. "Apply" writes the change and re-validates.
3. **Risk report.** Per brand-process, it counts primaries and trained backups. HIGH risk = 1 primary and
   0 backups on a required process. Suggests cross-training candidates (same pod, lowest load).
4. **AI copilot (if time).** Natural language → Claude with tools (`previewLeave`, `explainConflict`) →
   reuses the what-if engine. The AI never edits data directly. A human clicks Apply.
5. **Fairness and export.** Sunday-off balancing (in the weekly-off cost) and roster CSV download.
