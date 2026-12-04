# Architecture

## Stack and why

| Layer | Choice | Why |
|---|---|---|
| App | Next.js (App Router) + TypeScript | UI and API in one codebase, one deployment |
| UI | Tailwind only (no component library) | A few small own components (`ui.tsx`); nothing extra to learn or explain |
| DB | Neon Postgres via Prisma | Central shared database, free tier, quick wake-up. Prisma schema doubles as the data-model doc. |
| Hosting | Vercel | Always-on public URL, deploys on git push |
| Tests | Vitest | Fast unit tests for the pure engine |
| AI (optional) | Gemini API (plain `fetch`, no SDK) | Conflict explanations and copilot; free tier available. The key is server-side only. |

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
    risk/                single-point-of-failure report + people risk (USP 3)
    fairness/            Sunday/weekend/backup fairness per employee (USP 5)
    copilot/             AI copilot chat (USP 4)
    api/
      roster/            GET (saved roster + fresh conflicts), generate, edit, apply-suggestion
      changes/           preview (what-if, saves nothing), apply (save leave + repair)
      setup/[entity]/    POST create; [id]/ PUT update, DELETE (all auto-repair saved rosters)
      roster/export      CSV download (grid | detailed)
      ai/                chat (copilot), explain (one conflict)
  components/
    ui.tsx               Button, Modal, Card, SeverityBadge, ErrorText
    EntityTable, EntityForm, SetupManager, SetupTabs   generic setup screens
    Nav, MonthPicker, GenerateButton, ChangeFlow
    roster/              RosterView (state + actions), RosterGrid, CellPanel (why / edit / coverage /
                         day view), ConflictPanel (live list + one-click fixes), EmployeeCalendar
  lib/
    db.ts                Prisma client
    load.ts              DB -> engine input (EngineInput, incl. last month's final 31 days); saved roster <-> DB
    roster-service.ts    getRosterState (load + validate + coverage), applyWithRepair (change + repair),
                         saveAndRepairNextMonth
    month.ts             default month for pages (from today + saved rosters), next/previous month
    setup-config.ts      field and column definitions for every setup entity (client-safe)
    setup-server.ts      setup rows, input checks and Prisma writes per entity
    roster-view.ts       grid lookups and Group-by sections (client-safe)
    labels.ts            names, colours, date formatting (client-safe)
    csv.ts               roster -> CSV (grid and detailed)
    ai/gemini.ts         Gemini client: model fallback, 40 s timeout
    ai/copilot.ts        read-only tools over the engine, the tool-calling loop, explainConflict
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
      continuity.ts      cross-month: split-week weekly off and comp-offs carried from last month
      risk.ts            single-point-of-failure analysis (per brand-process) + employeeImpact (per person)
      coverage.ts        needed vs covered per brand-process per day (dashboard + grid)
      fairness.ts        fairness report per employee (USP 5)
      index.ts           public API: generateRoster, validateRoster, editEntry, applySuggestion,
                         previewChange, repairRoster, analyzeRisk, employeeImpact, coverageSummary, fairnessReport
      __tests__/         scenario tests (fixtures.ts + engine.test.ts)
scripts/
  check-roster.ts        dev check: run the engine on the real DB, optional --whatif
  preview-roster.ts      dev check: HTML preview of a generated month
  fairness-check.ts      dev check: conflict and fairness totals for a month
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
3. **Weekly offs.** Week by week. Inside each week, people who are the only one trained on a process
   (no backup) choose first; everyone else goes in order of fewest Sunday offs so far (so Sundays rotate),
   then the harder-to-schedule person, then employee code. Every candidate day gets a cost:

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

**Cross-month continuity:** `loadEngineInput` also loads the saved roster for the 31 days before the
month (`previousEntries`). `continuity.ts` uses it for two things:
- *Split first week* (e.g. Mon 26 Apr – Sun 2 May): if last month already gave the person a weekly off in
  that week, this month gives none; if it gave none, this month must give one even in 1–3 days. With no
  saved previous month it falls back to the 4-day rule. `weekNeedsOff()` is shared by the generator and
  the validator, so they always agree; the validator also counts a leave/holiday at the end of last month
  as that week's rest.
- *Comp-offs carried over:* holidays worked last month with no comp-off taken yet → INFO
  `COMP_OFF_CARRIED` with the expiry date.

Months depend on each other only in one direction (each month looks back). So after Generate, a manual
edit or a one-click fix on month M, `saveAndRepairNextMonth()` saves M and repairs month M+1 if it is saved
(`scopeOfChange` notices when M's split-week off changed). `applyWithRepair` walks saved months in date
order, so a repaired month is saved before the next one looks back at it.

**Manual edits:** `editEntry` sets one employee-day and locks it. It never moves other people
automatically; the validator shows the impact and the suggestions offer one-click fixes
(`applySuggestion`).

## USP design

1. **Explainable roster.** Every entry carries the `reason` written at decision time. Clicking a cell shows it.
2. **What-if and one-click fix.** `POST /api/changes/preview` returns the diff. Each gap lists ranked
   backups. "Apply" writes the change and re-validates.
3. **Risk report.** Per brand-process, it counts primaries and trained backups. HIGH risk = 1 primary and
   0 backups on a required process. Suggests cross-training candidates (same pod, lowest load).
   `/risk` shows both tables with a pod filter. "People risk" (`employeeImpact`) lists, per person, the
   brand-processes left short if they are away (trained people without them < highest requirement),
   which also covers D5 (one absence creating gaps across brands). "Train" adds a BACKUP assignment
   through the normal setup API, so saved rosters are repaired.
4. **AI copilot.** Natural language → Gemini with function calling → **read-only** tools that run the engine
   (`get_roster_summary`, `get_conflicts`, `who_works_on`, `get_employee_month`, `get_brand_coverage`,
   `preview_leave`, `get_risk`). The loop runs at most 6 tool rounds. `preview_leave` uses `previewChange` and
   returns a proposal card; only the manager's Apply click saves it (via `/api/changes/apply`). The AI never
   writes data. Tool results carry weekday names so the model never calculates dates. "Explain (AI)" on any
   conflict sends the conflict plus that day's facts and asks for cause, fixes with trade-offs and a
   recommendation. Model: `GEMINI_MODEL` or `gemini-3.5-flash-lite`, falling back to `gemini-flash-lite-latest`
   when busy (HTTP 503/429). Without `GEMINI_API_KEY` the AI buttons are hidden and the routes return 503.
5. **Fairness and export.** Sunday-off balancing (weekly-off cost + the "fewest Sundays chooses first"
   order). `fairnessReport()` (engine) feeds `/fairness`: Sunday/weekend offs, preferred days honoured,
   backup covers, holidays worked per person. Sunday comparisons include only people who prefer Sunday or
   have no preference. `GET /api/roster/export?format=grid|detailed` downloads CSV (grid = screen layout
   plus coverage rows; detailed = one row per employee-day with the reason).

## Performance and known limitations

From a senior review of the engine on 2026-12-04. The planned fixes are tracked in `docs/plan.md`,
Phase 4b. Useful for README answers 7 ("team doubled?") and 8 ("one more week?").

### Benchmark (before Phase 4b)

Synthetic companies shaped like the seed data (pods of 8, ~80% single-resource brands), one month:

| Employees | Brand-processes | Generate + validate | Validate alone | What-if (one sick day) | Days changed by what-if |
|---|---|---|---|---|---|
| 32 | 48 | 0.5 s | 0.07 s | 0.2 s | 2 |
| 100 | 152 | 1.4 s | 0.3 s | 0.5 s | 2 |
| 200 | 300 | 1.5 s | 1.1 s | 2.4 s | 2 |
| 400 | 600 | 5.5 s | 3.1 s | 6.7 s | 2 |
| 1,000 | ~1,500 | ~35 s (projected) | n/a | ~40 s (projected) | n/a |

- **Repair scales well:** a sick day changes only the affected days (2) at every size.
- **Raw speed doesn't:** doubling the company makes it about 3–4× slower (quadratic growth). It's fine
  for this brief (32 people, and 64 if doubled), but slow beyond a few hundred.

### Why it's slow (fix = Phase 4b H1)

For readability, several places loop over *everyone* instead of using a lookup table built once:

| Where | What it scans | Cost |
|---|---|---|
| `validate.ts` coverage check | all employees, for every brand-process × day | biggest (≈ 7.4M checks at 400 people) |
| `assign.ts` `countCovering` | all employees, for every brand-process × day | large |
| `weeklyOff.ts` pod crowding | the whole company, to find pod-mates | grows with company² |
| `context.ts` `approvedLeaveOn` | every leave, for every employee-day | grows with leaves × days |
| `calendar.ts` `requiredStaff` | every override, on every call | grows with overrides |

`coverage.ts` already uses the right pattern (index "brand-process|date → coverers" once).

### Algorithm limits (honest trade-offs)

1. **Greedy, not optimal.** Weekly offs are decided one person at a time (hardest first) and never
   revisited. That's fast and explainable, but it can miss a solution that needs a chain of swaps
   (A moves so B can move so C can cover). A reported gap is real for the roster produced, but it isn't
   proof that no better roster exists.
2. **Weekly-off scoring ignores load limits.** It assumes a backup has spare capacity. The validator
   still catches any overload or gap, but the generator could have chosen a better day.
3. **No maximum consecutive working days** (fix = Phase 4b H2). One off per Mon–Sun week allows up to
   12 days in a row (Monday off, then Sunday off the next week), also across a month boundary.
   Split weeks themselves are handled (cross-month continuity), but a streak is not checked yet.
   Sunday fairness is counted per month, not across months.
4. **One shift per day.** No hours, timings or night shifts (assumption 2).
5. **Repair looks one step out.** It includes colleagues who share a process with an affected person,
   but not colleagues of colleagues.
6. **Data layer.** Each save rewrites the whole month. Two managers editing at the same time means
   the last save wins (no version check yet).

### What already scales (keep as is)

- **The validator is independent of the generator.** Every HARD rule is re-checked whatever produced
  the roster.
- **The engine is pure** (no DB, no React), so it's deterministic, testable and swappable.
- **Every decision has a reason.** Repairs are minimal and keep manual (locked) edits.
- **The problem splits by pod naturally** (backups come from the same pod), so pods could be planned
  separately or in parallel.

### Path to scale

| Size | What's needed |
|---|---|
| Up to ~150 people | Works as is |
| Up to a few thousand | Phase 4b H1 (lookup tables). Same logic, same output. |
| 10,000+, shifts, complex labour rules | Replace only the **generator** (steps 3–4) with a constraint solver such as Google OR-Tools CP-SAT for optimal rosters. Keep the validator, repair, reasons and UI unchanged, which is what the pure-engine design allows. |
