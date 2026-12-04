# Architecture

## Stack and why

| Layer | Choice | Why |
|---|---|---|
| App | Next.js (App Router) + TypeScript | UI and API in one codebase, one deployment |
| UI | Tailwind only (no component library) | A few small own components (`ui.tsx`); nothing extra to learn or explain |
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
    changes/             change flow: add leave -> what-if preview -> apply
    setup/               index + setup/[entity]: CRUD for every entity, driven by setup-config.ts
    risk/                single-point-of-failure report (USP, Phase 4)
    api/
      roster/            GET (saved roster + fresh conflicts), generate, edit, apply-suggestion
      changes/           preview (what-if, saves nothing), apply (save leave + repair)
      setup/[entity]/    POST create; [id]/ PUT update, DELETE (all auto-repair saved rosters)
  components/
    ui.tsx               Button, Modal, Card, SeverityBadge, ErrorText
    EntityTable, EntityForm, SetupManager, SetupTabs   generic setup screens
    Nav, MonthPicker, GenerateButton, ChangeFlow
    roster/              RosterView (state + actions), RosterGrid, CellPanel (why / edit / coverage /
                         day view), ConflictPanel (live list + one-click fixes), EmployeeCalendar
  lib/
    db.ts                Prisma client
    load.ts              DB -> engine input (EngineInput); saved roster <-> DB
    roster-service.ts    getRosterState (load + validate + coverage), applyWithRepair (change + repair)
    setup-config.ts      field and column definitions for every setup entity (client-safe)
    setup-server.ts      setup rows, input checks and Prisma writes per entity
    roster-view.ts       grid lookups and Group-by sections (client-safe)
    labels.ts            names, colours, date formatting (client-safe)
    api.ts / client-api.ts   { data } / { error } helpers on the server and in the browser
    engine/              PURE: no Prisma/React imports
      types.ts           shared types
      dates.ts           "YYYY-MM-DD" helpers (UTC only)
      context.ts         lookup tables built once per run, plus the Plan (entries keyed by employee+date)
      calendar.ts        STEP 1: required staff per brand-process per day; month weeks
      availability.ts    STEP 2: leave, comp-off, holidays per employee per day
      weeklyOff.ts       STEP 3: chooses weekly offs (cost-based: coverage, preference, fairness)
      assign.ts          STEP 4: assigns tasks per day, fills gaps with ranked backups
      validate.ts        STEP 5: independent full check -> Conflict[] with suggestions
      repair.ts          change scope, minimal re-plan, what-if preview
      risk.ts            single-point-of-failure analysis
      coverage.ts        needed vs covered per brand-process per day (dashboard + grid)
      index.ts           public API: generateRoster, validateRoster, editEntry, applySuggestion,
                         previewChange, repairRoster, analyzeRisk, coverageSummary
      __tests__/         scenario tests (fixtures.ts + engine.test.ts)
scripts/
  check-roster.ts        dev check: run the engine on the real DB, optional --whatif
  preview-roster.ts      dev check: HTML preview of a generated month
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
  type: "COVERAGE_GAP" | "UNDERSTAFFED" | "OVERLOAD" | "WORKING_ON_LEAVE" | "NOT_TRAINED"
      | "NO_WEEKLY_OFF"                 // HARD
      | "PREFERENCE_OVERRIDDEN"          // SOFT (one summary per employee)
      | "HOLIDAY_WORKED" | "PENDING_LEAVE"; // INFO
  date?: string; brandProcessId?: string; employeeIds: string[];
  message: string;            // plain English
  suggestions: Suggestion[];  // ASSIGN_BACKUP | MOVE_WEEKLY_OFF | TRAIN_BACKUP | MANAGER_DECISION
};
```

Suggestion rules: `ASSIGN_BACKUP` lists trained colleagues working that day with spare load.
`MOVE_WEEKLY_OFF` is offered only if that colleague has another day that week they can be off
**without creating a new gap** (otherwise it would just move the problem). `TRAIN_BACKUP` appears
when fewer than 2 people are trained. `MANAGER_DECISION` appears when nobody can be assigned directly.
Sunday fairness is handled inside the weekly-off cost, not reported as a conflict.

## Scheduling engine

`generateRoster(input: EngineInput, month) → { entries, conflicts }`. Deterministic: same input, same output.

1. **Calendar.** For every brand-process and date: `required = operatingWeekdays has weekday AND
   (not holiday OR openOnHolidays)`, and `needed = override ?? minStaff`.
2. **Fixed unavailability.** Approved leave and comp-off → LEAVE / COMP_OFF. Holiday → HOLIDAY, unless a
   brand-process the employee is PRIMARY on is open that day (then WORK, and a comp-off credit is noted).
3. **Weekly offs.** Most constrained employees go first (sole primaries with no backup, then sole
   primaries, then the rest). Week by week, every candidate day gets a cost:

   | Term | Cost |
   |---|---|
   | each required slot left uncovered if this person is off (counting trained colleagues) | +100 |
   | each own process that would need a backup | +5 |
   | not a preferred day | +10 |
   | per Sunday off already given this month (fairness) | +3 |
   | per pod-mate already off that day (keep backups available) | +2 |
   | none of their own processes run that day (natural day off) | −15 |
   | repair only: it was already their off before the change (stability) | −20 |

   The cheapest day wins (ties: preferred, then earlier). Because 100 dominates, coverage always beats
   preference. The reason is recorded, e.g. *"Weekly off on Mon: a backup covers FitFuel · NDR that day.
   Preferred Sun was not used: a Sun off would leave PetPals · CS uncovered."*
4. **Task assignment.** For each date and required brand-process, working primaries are assigned.
   If below `needed`, backups are ranked (same pod, trained, working, under load, lowest load) and assigned.
5. **Validate.** `validateRoster()` runs independently over the result and produces all conflicts with
   suggestions. Shortfalls that couldn't be filled become HARD `COVERAGE_GAP` / `UNDERSTAFFED` conflicts.

**Repair (changes, F4):** `scopeOfChange(old, new)` diffs the two inputs (leaves, employees, rules,
overrides, assignments, brands, holidays) to find the affected employees and dates, then adds colleagues
who share a process with them (they may need to move their off to cover). `repairRoster` re-plans only
those people in only those weeks, keeps locked entries, prefers each person's existing off (stability),
re-assigns tasks for those days and re-validates. **What-if** (`previewChange`) runs the same repair on
a copy and returns new/resolved conflicts and the changed days, without saving.

**Setup changes (auto-repair):** every create/update/delete in Setup goes through
`applyWithRepair()` (`src/lib/roster-service.ts`). It loads the engine input and roster of every saved
month *before* the write, runs the write, loads the input *after*, then calls `scopeOfChange` +
`repairRoster` and saves the month if anything moved. No input snapshots are stored: the before/after
load is how the engine sees what changed. Applying a leave from the Changes page and the
`TRAIN_BACKUP` one-click fix use the same path. **Generate** always rebuilds the month from scratch
(manual edits for that month are replaced, after a confirmation).

**Manual edits:** `editEntry` sets one employee-day and locks it. It never moves other people
automatically; the validator shows the impact and the suggestions offer one-click fixes
(`applySuggestion`).

## USP design

1. **Explainable roster.** Every entry carries the `reason` written at decision time. Clicking a cell shows it.
2. **What-if and one-click fix.** `POST /api/changes/preview` returns the diff. Each gap lists ranked
   backups. "Apply" writes the change and re-validates.
3. **Risk report.** Per brand-process, it counts primaries and trained backups. HIGH risk = 1 primary and
   0 backups on a required process. Suggests cross-training candidates (same pod, lowest load).
4. **AI copilot (if time).** Natural language → Claude with tools (`previewLeave`, `explainConflict`) →
   reuses the what-if engine. The AI never edits data directly. A human clicks Apply.
5. **Fairness and export.** Sunday-off balancing (in the weekly-off cost) and roster CSV download.
