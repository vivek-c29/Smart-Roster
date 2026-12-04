# Smart Roster Management System

A browser-based tool that **generates, validates and manages monthly rosters** for a 30+ person
customer-support team working across many client brands, processes and pods. Every decision comes
with a plain-English reason, every rule is re-checked after every change, and nothing invalid is ever
shown as "fine".

**🔗 Live app:** LIVE_URL_HERE · **🎥 Demo video:** VIDEO_URL_HERE · 

---

## What it does

- **Generate a month** for the whole team in about half a second. It respects each brand-process's own
  operating calendar, public holidays, leave, comp-offs, one weekly off per week, minimum staffing,
  each person's daily load limit and preferred days off.
- **Validate everything, independently.** A separate validator re-checks every rule after generation and
  after every edit. Problems are labelled **HARD** (must be fixed or accepted) or **SOFT** (preference),
  each with a reason and suggested fixes.
- **Explain every cell.** Click any day in the roster to see *why* it was planned that way.
- **Handle changes without a rebuild.** Add a leave, see a **what-if preview** (new and resolved
  conflicts, who would cover), then apply it. Only the affected people and weeks are re-planned. Any
  setup change (rules, assignments, holidays...) repairs saved rosters automatically.
- **Five views:** company, pod, brand, process and employee, plus a day view ("who works on the 26th,
  and is every brand covered?").
- **Extras (USPs):** one-click fixes, a single-point-of-failure **risk report**, a **fairness report**
  (Sundays, preferences, backup load), **CSV export**, and an **AI copilot** (Gemini) that answers
  questions through read-only engine tools. The AI never changes data by itself.

## Screenshots

_Screenshots will be added here (roster grid with the "Why" panel, the what-if preview, the risk report)._

## Try it in 2 minutes (guided path)

1. **Dashboard:** January 2027 is generated: 992 employee-days, ~99.5% of required slots covered,
   **6 HARD conflicts**. Each of them is real, not a bug (see below).
2. **Roster:** Pod Alpha's coverage row for **Glowify · CS** is red (`0/1`) on Sundays. Click a red cell:
   Riya is the only person trained on Glowify, and nobody is a backup. Click Riya's `OFF` cell to read
   *why* her weekly off is on Sunday.
3. **Republic Day (26 Jan):** click the "26" header. Closed processes are off; 365-day brands are still
   covered, and the people working earn a comp-off.
4. **Changes:** pick *A05 Rohit Mehta*, sick on 13 Jan, and preview it. There are 0 new conflicts, and
   2 colleagues are moved to cover him, each with a reason. Nothing is saved until you press Apply.
5. **Risk:** Glowify and LittleSprout are flagged HIGH, with suggested people to cross-train.
6. **AI copilot:** ask *"What if A05 is sick on 13 Jan?"* or *"Why does Glowify have gaps?"*

## Sample data

4 pods · 32 employees · 22 brands (18 single-employee = 82%) · 42 brand-processes · 83 assignments ·
2027 and 2028 Indian public holidays · 6 leaves in January. Built-in demo cases:

| Case | What it shows |
|---|---|
| **Glowify:** Riya is the only person on a 365-day CS process, with no backup | An unavoidable gap on her weekly off, flagged HARD with fixes |
| **Ananya** works on 2 brands (AuraJewels + LittleSprout); on leave 11–12 Jan | One absence creating gaps across brands (backup covers AuraJewels; LittleSprout has none) |
| **FitFuel:** 3 people on 3 different processes | A multi-employee brand split by process |
| **SnapKart:** 2 people **share** CS, which needs 2 on Mondays (override) | A shared process and a day-specific minimum |
| **FitFuel**'s processes have different calendars: CS is 365-day, ACC every day except holidays, NDR has Sundays & holidays off | Rules are per brand-process, not per brand |

All names, brands and holidays are fictional.

---

## Tell us how you think

### 1. How are employees, brands, processes, pods and their relationships modelled?

The key idea: **the unit that needs coverage is a brand-process** (e.g. "Glowify · CS"), not a brand.
That is what lets two processes of the same brand have different calendars and staffing.

```
Pod 1──* Employee            (one employee per pod has isPodLead = true)
Pod 1──* Brand
Brand 1──* BrandProcess *──1 Process        operatingWeekdays, openOnHolidays, minStaff
BrandProcess 1──* CoverageOverride          a different minimum on a date or on a weekday
BrandProcess 1──* Assignment *──1 Employee  role = PRIMARY (normally does it) | BACKUP (trained to cover)
Employee 1──* Leave                         PLANNED | SICK | COMP_OFF, approved/pending/rejected
Holiday                                     company-wide dates
Roster (one per month) 1──* RosterEntry 1──* RosterTask
   RosterEntry = one employee on one day: WORK | WEEKLY_OFF | LEAVE | HOLIDAY | COMP_OFF,
                 plus a reason (text) and locked (set by a manual edit)
   RosterTask  = a brand-process they cover that day, and whether it is a backup cover
```

- **Many-to-many through `Assignment`:** one employee can be on several brands and processes, and one
  brand-process can have several people. The role says who normally does it and who can step in.
- **An employee's schedule is separate from a brand's calendar.** The brand-process says *when cover is
  needed*; the roster says *who works when*.
- **Conflicts and comp-off credits are computed, never stored**, so they can never be stale.
- Everything a manager might change lives in the database and is editable in the Setup pages.

### 2. How is a roster generated and checked against constraints?

A pure TypeScript engine (no database or UI code inside, so it's deterministic and unit-tested) runs
5 steps:

1. **Calendar.** For each brand-process and day: is it required, and how many people? (Operating
   weekdays, holidays, then date/weekday overrides.)
2. **Fixed unavailability.** Approved leave and comp-offs, and holidays (unless the person's process is
   open that day, which earns a comp-off).
3. **Weekly offs.** Week by week, each person's possible days off get a *cost*: +100 for each required
   slot it would leave uncovered, +10 if it isn't their preferred day, +3 per Sunday off they already
   have, +2 per pod-mate already off, −15 if none of their processes run that day. The cheapest day wins.
   Because 100 dominates, **coverage always beats preference**. People with no backup choose first;
   then whoever has had the fewest Sundays off.
4. **Tasks.** Primaries cover their own processes; any shortfall is filled with ranked backups (trained,
   same pod, working, under their load limit, lowest load, fewest covers so far).
5. **Validate.** An **independent** validator re-checks every rule on the finished roster: coverage,
   overload, working on leave, not trained, a week without an off, overridden preferences, holiday
   work, pending leave. The generator is never trusted on its own; the same validator runs after every
   manual edit and every change.

Every entry records its `reason`, e.g. *"Weekly off on Mon: a backup covers FitFuel · NDR that day.
Preferred Sun was not used: a Sun off would leave PetPals · CS uncovered."*

### 3. How do you handle single-resource brands versus multi-employee brands?

Same model, different slack.

- **Single-resource:** the engine tries to put the person's weekly off on a day their process is
  closed (cost −15) or a trained backup can cover it. The risk report flags these brand-processes, and
  "People risk" shows that if Ananya is away, LittleSprout has nobody.
- **Multi-employee:** people split processes (FitFuel) or share one (SnapKart). For a shared process,
  `minStaff` and overrides say how many are needed, and the engine counts everyone covering it. When one
  person is absent, the validator checks that **the remaining people still meet the minimum** (an
  `UNDERSTAFFED` conflict if not), and the weekly-off costs keep sharers from being off the same day.

### 4. What happens when the only employee for a brand is unavailable on a required day?

In order:
1. A **trained backup** who is working and under their load limit covers it, and both cells say why.
2. If the backup is on their weekly off, the validator suggests **moving that off** to another day in
   the same week, but only if that doesn't create a new gap.
3. If nobody can cover, the roster is **still produced**, and the day is flagged **HARD
   `COVERAGE_GAP`** with a plain-English reason and fixes: *train a named colleague as backup* (one
   click), or *a manager decision* (overtime, or agreeing reduced cover with the client).

The engine never makes someone work 7 days to hide a gap (assumption 12). Glowify in the demo is
exactly this case: 4 Sunday gaps, each explained.

### 5. How do you handle conflicting requirements or insufficient staffing?

- **Clear priorities.** HARD rules (coverage, approved leave, load limit, weekly off) always beat SOFT
  rules (preferred day, Sunday fairness). The cost function encodes this (+100 vs +10), and when a SOFT
  rule is overridden the reason says so (a `PREFERENCE_OVERRIDDEN` entry).
- **When two HARD rules collide** (a sole agent on a 7-day process: coverage vs the weekly off), the
  engine keeps the weekly off and reports the gap. A human decides the trade-off.
- **Never silently invalid.** Conflicts are listed by severity with suggestions; one-click fixes are
  re-validated; the validator, not the generator, is the source of truth.

### 6. What is automated, and what stays under human control? Why?

| Automated | Human-controlled |
|---|---|
| Generating the month | Approving leave (pending leave is only flagged) |
| Validating after every change | Applying a fix (one click, but a click) |
| Repairing only the affected people and weeks after a change | Cross-training (adding a backup) |
| Ranking backups and suggesting fixes | Overtime and client agreements on reduced cover |
| Explaining every decision; risk and fairness reports | Regenerating from scratch (asks first; it replaces manual edits) |
| AI answers and what-if previews (read-only) | Saving anything the AI proposes |

**Why:** the system is good at rules and arithmetic, but it doesn't know context (an employee's
situation, a client relationship), and someone has to be accountable for trade-offs like overtime.
Manual edits are **locked**, so automation never undoes a human decision, and the AI can only advise.

### 7. What would change if the team and number of brands doubled?

The current design handles that size comfortably. Benchmark on synthetic companies shaped like the
seed data (one month):

| Employees | Brand-processes | Generate + validate | What-if (one sick day) | Days changed by the what-if |
|---|---|---|---|---|
| 32 | 48 | 0.5 s | 0.2 s | 2 |
| 100 | 152 | 1.4 s | 0.5 s | 2 |
| 200 | 300 | 1.5 s | 2.4 s | 2 |
| 400 | 600 | 5.5 s | 6.7 s | 2 |

- **Doubling (64 people) is fine.** Repair stays minimal at every size (a sick day changes 2 days).
- **Beyond a few hundred**, raw speed grows quadratically because, for readability, some checks scan
  everyone instead of using lookup tables. The fix is known and contained: build indexes once
  ("who covers X on day Y", leaves by employee, pod-mates). One module already uses this pattern.
- **Product changes at that scale:** logins and roles (pod leads edit their own pod), an approval
  workflow, planning pods separately (backups come from the same pod, so the problem splits naturally),
  a paged or virtualised grid, and save conflicts handled with a version check.

### 8. With one more week, what would you improve first?

1. **Max consecutive working days** as a rule. Today, an off on Monday then Sunday the next week allows
   12 days in a row.
2. **Speed refactor** (the lookup tables above), proved by a test that the output is identical.
3. **Smarter search when greedy fails.** Weekly offs are chosen one person at a time and never
   revisited; a swap-improvement pass (A moves so B can cover) would find rosters greedy misses.
4. **Login, roles and an approval workflow** for leave and published rosters, with change notifications.
5. **Shift times** (morning/evening/night) instead of one general shift.
6. **Separate dev and production databases** (a Neon branch), and end-to-end browser tests.

---

## How the engine works (short)

```
loadEngineInput(month)  ── DB → plain data
        │
generateRoster ─ 1 calendar → 2 unavailability → 3 weekly offs → 4 tasks/backups → 5 validateRoster
        │                                                             (independent re-check)
editEntry / applySuggestion ─ change one day, lock it, re-validate
previewChange / repairRoster ─ diff old vs new data → re-plan only affected people & weeks
analyzeRisk / employeeImpact / fairnessReport / coverageSummary ─ reports for the UI
```

Full details, including the cost table, data model and known limitations: [`docs/architecture.md`](docs/architecture.md).

## Assumptions

The brief says not all information is given. These are ours (also in
[`docs/assumptions.md`](docs/assumptions.md)); most are configurable in the app.

### Working pattern
1. **6-day week.** Each employee gets 1 weekly off per Monday–Sunday week.
   *Partial weeks at month edges:* a week split across two months gets exactly one weekly off.
   If the previous month's roster is saved, the engine reads what it actually did: if it already gave
   the person an off in that week, this month gives none; if not, this month gives one, even when only
   1–3 days of the week fall in this month. If the previous month is not saved, the month holding
   4 or more of the week's days gives the off. Re-planning a month automatically repairs the next
   saved month's first week.
   *Not yet enforced:* a maximum number of consecutive working days. Today, an off on Monday one week
   and Sunday the next allows 12 days in a row. Planned in `docs/plan.md` Phase 4b (H2). Update this
   note if it gets built.
2. **One general shift per day.** We don't model shift times. A day is "working" or "off".
3. **Daily load limit.** A working employee can cover several brand-processes on the same day, up to
   `maxDailyLoad` (default 3, set per employee). This stops the engine solving every gap by overloading one person.
4. **"Overlapping responsibilities / incompatible shifts"**, in a model without shift times, means:
   working more brand-processes than the load limit, or being rostered on a day with approved leave.

### Calendars and holidays
5. **Operating calendar per brand-process:** which weekdays it runs, and whether it runs on public
   holidays. The three presets from the brief map onto this:
   - 365-day: all weekdays, open on holidays
   - Holidays off: all weekdays, closed on holidays
   - Sundays and holidays off: Mon–Sat, closed on holidays
   Custom weekday sets are allowed.
6. **Public holidays** are one company-wide list (sample Indian holidays), editable. An employee is
   off on a holiday unless one of their brand-processes is open that day and needs them.
7. **Comp-off:** working on a public holiday earns 1 comp-off credit, valid for 30 days. Credits are
   counted from the roster and shown in the employee view. Using one is recorded as an approved
   leave of type comp-off. Credits earned last month carry over: if a holiday worked in the last 30 days
   of the previous month has no matching comp-off taken yet, the next month shows an INFO reminder with
   the expiry date. Comp-offs earned before the first roster in the system (e.g. in December)
   are entered directly as approved comp-off leave.
8. **Assignments have a role.** `PRIMARY` means the employee normally handles that brand-process.
   `BACKUP` means they are trained to cover it when needed.
9. **Backup rules:** a backup must hold a `BACKUP` (or `PRIMARY`) assignment on that brand-process,
   should be in the same pod as the brand, must be working that day and must be under their load limit.
   Ties go to the lowest load that day, then the fewest backup covers so far this month.
10. **Pod leads** are regular employees with an `isPodLead` flag. They may hold assignments and act as
    backups, and they appear first in their pod's view.

### Priorities
11. **HARD constraints** (never broken silently): minimum coverage on required days, approved leave and
    comp-offs, the load limit, one weekly off per week.
    **SOFT constraints** (broken only with a recorded reason): preferred weekly-off day, fair spread of
    Sunday offs.
    Coverage beats preference. Example: the sole employee of a 365-day brand who prefers Sundays off
    gets another day off, and the roster explains why.
12. **When HARD constraints conflict** (e.g. a single-resource 365-day brand with no trained backup:
    coverage and the weekly off can't both hold), the engine keeps the weekly off, flags the coverage
    gap as a HARD conflict and suggests fixes (assign a backup, move the off, approve overtime).
    The manager decides. The engine does not make people work 7 days.

### Data and scope
13. Single company and timezone. Dates are calendar dates with no time component.
14. No login or roles in the core build. Anyone with the URL acts as the operations manager.
    The approval workflow is out of scope unless time allows.
15. All names, brands and holidays in the sample data are fictional.
16. **Changes keep rosters current.** Editing setup data (leave, rules, assignments, employees, holidays...)
    automatically repairs every saved roster, re-planning only the affected people and weeks and keeping
    manual edits. **Generate** rebuilds a month from scratch and replaces its manual edits (the app asks first).
17. **Sunday fairness** applies to people who prefer Sunday or have no preference. Each week, people with the
    fewest Sunday offs so far choose first (after people with no backup, who must choose first so clients stay
    covered). Someone who prefers a weekday is not counted as "short of Sundays".
18. **The AI only advises.** The copilot reads the roster through the same engine and can preview a leave,
    but it cannot save anything. Every change needs the manager's click. AI text is never the source of truth;
    the validator is.
19. The demo month is **January 2027** (includes Republic Day, 26 Jan, to show holiday handling).
    Nothing in the code is tied to it: with no `?month=` in the URL, pages open next month if its roster
    is saved, else this month, else the latest saved month, else next month. The sample data has
    holidays for 2027 and 2028 (Holi and Diwali dates are approximate and editable).

## Tech stack

| Layer | Choice |
|---|---|
| App | Next.js 16 (App Router) + TypeScript, React 19 |
| UI | Tailwind CSS (no component library) |
| Database | Neon Postgres via Prisma 7 (`pg` driver adapter) |
| Hosting | Vercel (functions in Singapore, next to the database) |
| Tests | Vitest: 22 engine scenario tests |
| AI (optional) | Gemini API with function calling (plain `fetch`) |

## Project structure

```
prisma/              schema.prisma (data model), seed.ts (sample data), migrations
src/lib/engine/      the pure scheduling engine + tests   ← the core
src/lib/             DB bridge (load.ts), roster service, setup config, CSV, AI client and tools
src/app/             pages: dashboard, roster, changes, risk, fairness, copilot, setup
src/app/api/         JSON routes: roster, changes, setup, export, ai
src/components/      roster grid, side panel, conflict panel, generic setup table/form, ...
scripts/             dev checks: check-roster, preview-roster, fairness-check
docs/                requirements, assumptions, architecture, plan
```

## Run it locally

Requirements: Node.js 20.9+ and a Postgres database (a free [Neon](https://neon.tech) project works).

```bash
git clone https://github.com/vivek-c29/Smart-Roster.git
cd Smart-Roster
npm install
cp .env.example .env        # then fill in the values (see below)
npx prisma migrate deploy   # create the tables
npx prisma db seed          # load the sample data
npm run dev                 # http://localhost:3000, then press "Generate roster"
```

`.env` values:

| Variable | What |
|---|---|
| `DATABASE_URL` | Postgres connection string (Neon: the **pooled** one) |
| `DIRECT_URL` | Direct (non-pooled) connection string, used by migrations |
| `GEMINI_API_KEY` | Optional. Enables the AI copilot and "Explain" buttons ([Google AI Studio](https://aistudio.google.com)) |
| `GEMINI_MODEL` | Optional. Default `gemini-3.5-flash-lite` |

Useful commands:

```bash
npm test                                                  # engine tests
npm run build                                             # production build
npx tsx scripts/check-roster.ts 2027-01                   # engine on real data, summary
npx tsx scripts/check-roster.ts 2027-01 --whatif A05 2027-01-13   # what-if from the terminal
npm run db:reset && npx prisma db seed                    # back to clean sample data
```

## Known limitations

- One general shift per day (no shift times).
- No login: anyone with the URL acts as the operations manager.
- The weekly-off search is greedy: fast and explainable, but not guaranteed optimal.
- No max-consecutive-days rule yet (see answer 8).
- Each save rewrites the whole month; two simultaneous editors means the last save wins.
- AI answers take ~10–20 s on the free tier and depend on Gemini being available; the app works fully
  without it.
