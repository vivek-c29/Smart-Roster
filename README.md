# Smart Roster Management System

A browser-based tool that **generates, validates and manages monthly rosters** for a 30+ person
customer-support team working across many client brands, processes and pods.

- **Every decision is explained.** Click any roster cell to see why it was planned that way.
- **Every rule is re-checked after every change.** An independent validator is the source of truth.
- **Nothing invalid is shown as "fine".** If a rule can't be met, the gap is flagged with a reason and fixes.

**🔗 Live app:** LIVE_URL_HERE · **🎥 Demo video:** VIDEO_URL_HERE

---

## Contents

- [What it does](#what-it-does)
- [Architecture)](#architecture-hld)
- [Request flows](#request-flows)
- [API reference](#api-reference)
- [Try it in 2 minutes](#try-it-in-2-minutes)
- [Sample data](#sample-data)
- [Tell us how you think](#tell-us-how-you-think)
- [Key assumptions](#key-assumptions)
- [Tech stack and project structure](#tech-stack-and-project-structure)
- [Run it locally](#run-it-locally)
- [Known limitations](#known-limitations)

---

## What it does

- **Generates a whole month in well under a second.** It respects each brand-process's own operating
  calendar, public holidays, leave, comp-offs, one weekly off per week, a maximum number of working
  days in a row, minimum staffing, each person's daily load limit and preferred days off.
- **Validates independently.** Every problem is labelled **HARD** (must be fixed or accepted),
  **SOFT** (a preference was overridden) or **INFO**, and comes with a plain-English reason and
  suggested fixes.
- **Handles changes without a rebuild.** Add a leave, see a **what-if preview** (new and resolved
  conflicts, who would cover), then apply it. Only the affected people and weeks are re-planned, and
  any setup change repairs saved rosters automatically.
- **Five views:** company, pod, brand, process and employee, plus a day view
  ("who works on the 26th, and is every brand covered?").
- **Extras (USPs):**
  - one-click fixes
  - a single-point-of-failure **risk report**
  - a **fairness report** (Sundays, preferences, backup load)
  - **CSV export**
  - an **AI copilot** (Gemini) that answers through read-only engine tools and never changes data by itself

---

## Architecture 

```mermaid
flowchart TB
    U(["👤 Ops Manager"])
    B["🖥️ Web Browser"]

    subgraph V["☁️ Vercel · Next.js 16"]
        direction TB
        FE["Web UI<br/>(SSR pages)"]
        API["REST API<br/>/api/*"]
        SVC["Service Layer"]
        ENG["⚙️ Scheduling Engine"]
    end

    DB[("🗄️ PostgreSQL<br/>Neon")]
    AI["🤖 Gemini API"]

    U --> B
    B -->|HTTPS| FE
    B -->|JSON| API
    FE --> SVC
    API --> SVC
    SVC <--> ENG
    SVC -->|Prisma| DB
    SVC -.->|optional| AI

    classDef ext fill:#f3f4f6,stroke:#6b7280,color:#111827
    classDef app fill:#e0e7ff,stroke:#4f46e5,color:#111827
    classDef core fill:#dcfce7,stroke:#16a34a,color:#111827
    classDef data fill:#fef3c7,stroke:#d97706,color:#111827
    class U,B,AI ext
    class FE,API,SVC app
    class ENG core
    class DB data
```

| Component | Responsibility |
|---|---|
| **Web UI** | Server-rendered React pages: dashboard, roster (5 views), changes, risk, fairness, copilot, setup |
| **REST API** | Thin routes: check input, call the service layer, return `{ data }` or `{ error }` |
| **Service Layer** | The only code that talks to the database. Loads data for the engine, saves rosters in one transaction, auto-repairs saved months after any change |
| **Scheduling Engine** | Pure TypeScript (no DB, no UI): generates, validates, repairs and explains rosters. Deterministic and covered by 33 tests |
| **PostgreSQL (Neon)** | Master data and saved rosters. Conflicts are computed, never stored, so they can never be stale |
| **Gemini API** | Optional AI copilot. It reads through engine tools only and can never save anything |

Inside the engine, every roster goes through the same pipeline:

```mermaid
flowchart LR
    A["1 · Calendar"] --> B["2 · Availability"] --> C["3 · Weekly offs"] --> D["4 · Tasks & backups"] --> E["5 · Validate"]
```

---

## Request flows

### 1. Generating a month

```mermaid
sequenceDiagram
    autonumber
    actor M as Manager
    participant UI as Browser
    participant API as POST /api/roster/generate
    participant L as load.ts
    participant E as Engine
    participant DB as Neon Postgres

    M->>UI: picks January 2027, clicks "Generate roster"
    UI->>API: { month: "2027-01" }
    API->>L: loadEngineInput(month)
    L->>DB: employees, brand-process rules, assignments,<br/>leaves, holidays, previous month's tail
    DB-->>L: rows
    L-->>API: plain EngineInput
    API->>E: generateRoster(input)
    Note over E: 1 calendar → 2 unavailability → 3 weekly offs<br/>→ 4 tasks & backups → 5 independent validation
    E-->>API: entries (each with a reason) + conflicts
    API->>DB: saveRoster (one transaction) + repair next saved month
    API-->>UI: entry count + HARD / SOFT / INFO totals
    UI-->>M: dashboard shows coverage % and conflicts
```

### 2. Handling a change: what-if, then apply

```mermaid
sequenceDiagram
    autonumber
    actor M as Manager
    participant UI as Changes page
    participant API as API routes
    participant S as roster-service
    participant E as Engine
    participant DB as Neon Postgres

    M->>UI: "Rohit Mehta is sick on 13 Jan" → Preview
    UI->>API: POST /api/changes/preview { month, leave }
    API->>DB: load input + saved roster
    API->>E: previewChange(oldInput, oldInput + leave, entries)
    Note over E: scopeOfChange finds the affected people & weeks<br/>repairRoster re-plans only those, keeps manual edits<br/>validate before vs after
    E-->>API: new / resolved conflicts + changed days
    API-->>UI: preview (nothing saved)
    UI-->>M: "0 new conflicts · Ishita and Neha cover him"
    M->>UI: clicks Apply
    UI->>API: POST /api/changes/apply { month, leave }
    API->>S: applyWithRepair(write leave, months around it)
    S->>DB: load "before" → insert leave → load "after"
    S->>E: scopeOfChange + repairRoster for each saved month
    S->>DB: save repaired months
    API-->>UI: repair report (days changed per month)
```

### 3. Asking the AI copilot

```mermaid
sequenceDiagram
    autonumber
    actor M as Manager
    participant UI as Copilot page
    participant API as POST /api/ai/chat
    participant C as ai/copilot
    participant E as Engine (via roster-service)
    participant G as Gemini API

    M->>UI: "What if A05 is sick on 13 Jan?"
    UI->>API: { month, messages }
    API->>C: askCopilot(month, messages)
    C->>E: getRosterState(month)
    C->>G: question + read-only tool definitions
    loop at most 6 rounds
        G-->>C: function call (e.g. preview_leave)
        C->>E: run the tool (read-only)
        E-->>C: facts from the engine
        C->>G: tool result
    end
    G-->>C: final answer
    C-->>API: reply + tools used + leave proposal
    API-->>UI: answer, with an "Apply" button for the proposal
    Note over M,UI: The AI never saves. Apply goes through flow 2.
```

---

## API reference

All routes return `{ data }` on success or `{ error }` with a proper HTTP status.

| Method | Route | What it does |
|---|---|---|
| `GET` | `/api/roster?month=YYYY-MM` | Saved roster with fresh conflicts and coverage totals |
| `POST` | `/api/roster/generate` | Builds a month from scratch, validates it and saves it |
| `POST` | `/api/roster/edit` | Manual change to one employee-day; locked, then re-validated |
| `POST` | `/api/roster/apply-suggestion` | One-click fix for a conflict suggestion |
| `GET` | `/api/roster/export?month=&format=grid\|detailed` | CSV download |
| `POST` | `/api/changes/preview` | What-if for a new leave. Saves nothing. |
| `POST` | `/api/changes/apply` | Saves the leave and repairs affected saved rosters |
| `POST` | `/api/setup/:entity` | Creates a pod, employee, brand, rule, assignment, holiday or leave, then auto-repairs |
| `PUT` / `DELETE` | `/api/setup/:entity/:id` | Updates or deletes a record, then auto-repairs |
| `PUT` | `/api/settings` | Roster rules (max working days in a row), then auto-repairs |
| `POST` | `/api/ai/chat` | AI copilot question (read-only tools) |
| `POST` | `/api/ai/explain` | AI explanation of one conflict |

---

## Try it in 2 minutes

1. **Dashboard:** January 2027 is generated, with 992 employee-days, about 99.5% of required slots
   covered and **6 HARD conflicts**. Each one is real, not a bug.
2. **Roster:** Pod Alpha's coverage row for **Glowify · CS** is red (`0/1`) on Sundays. Click a red
   cell: Riya is the only person trained on Glowify, with no backup. Click her `OFF` cell to read
   *why* her weekly off is on Sunday.
3. **Republic Day (26 Jan):** click the "26" header. Closed processes are off; 365-day brands are still
   covered, and whoever works earns a comp-off.
4. **Changes:** preview *A05 Rohit Mehta* sick on 13 Jan. There are 0 new conflicts, and 2 colleagues
   are moved to cover him, each with a reason. Nothing is saved until you press Apply.
5. **Risk:** Glowify and LittleSprout are flagged HIGH, with suggested people to cross-train.
6. **AI copilot:** ask *"What if A05 is sick on 13 Jan?"* or *"Why does Glowify have gaps?"*

---

## Sample data

**4 pods · 32 employees · 22 brands (18 single-employee = 82%) · 42 brand-processes · 83 assignments**,
plus 2027–2028 Indian public holidays and 6 leaves in January. All names are fictional.

| Built-in case | What it demonstrates |
|---|---|
| **Glowify:** Riya alone on a 365-day CS process, no backup | An unavoidable gap on her weekly off, flagged HARD with fixes |
| **Ananya** on 2 brands, on leave 11–12 Jan | One absence creating gaps across brands (AuraJewels has a backup; LittleSprout has none) |
| **FitFuel:** 3 people on 3 processes with different calendars | A brand split by process; rules are per brand-process, not per brand |
| **SnapKart:** 2 people **share** CS, which needs 2 on Mondays | A shared process with a day-specific minimum |

---

## Tell us how you think

### 1. How did you model employees, brands, processes, pods and their relationships?

The key idea: **the unit that needs coverage is a brand-process** (e.g. "Glowify · CS"), not a brand.
That's what lets two processes of the same brand have different calendars and staffing.

```
Pod 1──* Employee            (one employee per pod has isPodLead = true)
Pod 1──* Brand
Brand 1──* BrandProcess *──1 Process        operatingWeekdays, openOnHolidays, minStaff
BrandProcess 1──* CoverageOverride          a different minimum on a date or weekday
BrandProcess 1──* Assignment *──1 Employee  role = PRIMARY (normally does it) | BACKUP (trained to cover)
Employee 1──* Leave                         PLANNED | SICK | COMP_OFF · approved / pending / rejected
Holiday                                     company-wide dates
Roster (one per month) 1──* RosterEntry 1──* RosterTask
```

- **Many-to-many through `Assignment`:** one person can work on several brand-processes, and one
  brand-process can have several people. The role says who normally does it and who can step in.
- **A brand's calendar is separate from an employee's schedule.** The brand-process says *when cover
  is needed*; the roster entry says *who works when*, and why.
- **Everything a manager may change** lives in the database and is editable on the Setup pages.

### 2. How does the system generate a roster and check the constraints?

The pure engine runs 5 steps:

1. **Calendar:** for each brand-process and day, is it required and how many people? (operating
   weekdays, holidays, then date or weekday overrides)
2. **Fixed unavailability:** approved leave, comp-offs and holidays. Someone whose process is open on a
   holiday works it and earns a comp-off.
3. **Weekly offs:** each candidate day gets a *cost*, and the cheapest wins:
   - +100 for each required slot it would leave uncovered
   - +100 per day past the max-days-in-a-row limit
   - +10 if it isn't the preferred day
   - +3 per Sunday off already given (fairness)
   - +2 per pod-mate already off
   - −15 if none of the person's processes run that day

   Because 100 dominates, **HARD rules always beat preferences**. People with no backup choose first.
4. **Tasks:** primaries take their own processes, and shortfalls go to ranked backups (trained, same
   pod, working, under load limit, lowest load).
5. **Validate:** an **independent** validator re-checks everything (coverage, overload, working on
   leave, not trained, no weekly off, days in a row, preferences). It runs again after every edit and
   change.

Every entry records its reason, e.g. *"Weekly off on Mon: a backup covers FitFuel · NDR that day.
Preferred Sun was not used: a Sun off would leave PetPals · CS uncovered."*

### 3. How did you handle single-resource brands versus multi-employee brands?

Same model, different slack:

- **Single-resource:** the engine places the weekly off on a day the process is closed, or a day a
  trained backup can cover. The risk report flags any brand-process where one absence leaves nobody.
- **Multi-employee:** people either split processes (FitFuel) or share one (SnapKart). For a shared
  process, `minStaff` and overrides say how many are needed. If one person is away, the validator
  checks that the rest still meet the minimum (`UNDERSTAFFED` if not), and the weekly-off costs keep
  sharers from taking the same day off.

### 4. What happens when an employee who manages all of a brand's processes is unavailable on a required working day?

1. A **trained backup** who is working and under their load limit covers it, and both cells say why.
2. If the backup is on weekly off, the system suggests **moving that off** within the week, but only if
   that doesn't create a new gap somewhere else.
3. If nobody can cover, the roster is **still produced**. The day is flagged as a **HARD coverage
   gap**, with fixes: train a named colleague as a backup (one click), or a manager decision
   (overtime, or agreeing reduced cover with the client).

The engine never makes someone work 7 days to hide a gap. Glowify in the demo is exactly this case.

### 5. How does the system handle conflicting requirements or insufficient staffing?

- **Clear priorities:** HARD rules (coverage, leave, load limit, weekly off, days in a row) always beat
  SOFT rules (preferred day, Sunday fairness). Every overridden preference is reported with its reason.
- **When two HARD rules collide** (a sole agent on a 7-day process: coverage vs. the weekly off), the
  engine keeps the weekly off and reports the gap. The trade-off is a human decision.
- **Never silently invalid:** conflicts are listed by severity with suggestions, and one-click fixes
  are re-validated before they count.

### 6. Which parts did you automate, and which did you leave under human control? Why?

| Automated | Human-controlled |
|---|---|
| Generating the month | Approving leave (pending leave is only flagged) |
| Validating after every change | Applying a fix (one click, but still a click) |
| Repairing only the affected people and weeks | Cross-training (adding a backup) |
| Ranking backups and suggesting fixes | Overtime and reduced-cover agreements with clients |
| Explanations, risk and fairness reports | Regenerating from scratch (asks first: it replaces manual edits) |
| AI answers and what-if previews (read-only) | Saving anything the AI proposes |

**Why:** the system is good at rules and arithmetic, but it doesn't know context (a person's situation,
a client relationship), and someone must own trade-offs like overtime. Manual edits are **locked**, so
automation never undoes a human decision.

### 7. If the company doubled its team and brand count, what would you change?

Nothing is needed at that size. Benchmark (`npx tsx scripts/benchmark.ts`, made-up companies, one month):

| Employees | Generate + validate (before → after speed work) | What-if, one sick day | Days changed by the what-if |
|---|---|---|---|
| 32 | 0.27 s → 0.06 s | 0.37 s → 0.06 s | 2 |
| 100 | 1.40 s → 0.18 s | 2.02 s → 0.20 s | 2 |
| 200 | 2.82 s → 0.33 s | 5.03 s → 0.34 s | 2 |
| 400 | 18.2 s → 0.67 s | 19.5 s → 0.65 s | 2 |

- **What made it fast:** the first version scanned the whole team inside other loops, so time grew with
  the square of the team. Now each question is a lookup in a table built once per run. A test hashes the
  full roster before and after the change, and they match.
- **Repair stays minimal at every size:** one sick day changes 2 days, whether there are 32 people or 400.
- **At much larger scale:** logins and roles (pod leads edit their own pod), an approval workflow,
  planning pods separately (backups come from the same pod, so the problem splits naturally), a
  virtualised grid, and version checks for simultaneous edits.

### 8. If you had one more week, what would you improve first?

Already done in the extra time: the speed work above, the max-days-in-a-row rule and cross-month
continuity. Next:

1. **Login, roles and approval workflows** for leave and published rosters, with change notifications.
2. **Shift times** (morning, evening, night) instead of one general shift.
3. **Separate dev and production databases** (a Neon branch) and end-to-end browser tests.

---

## Key assumptions

The brief leaves some details open. These are the main assumptions; the full list, with reasoning, is
in [`docs/assumptions.md`](docs/assumptions.md). Most are editable in the app.

- **Working pattern**
  - **6-day week:** one weekly off per Monday–Sunday week. A week split across two months gets exactly
    one off, decided by reading the previous month's saved roster.
  - **Max working days in a row (HARD):** default **10**, editable (6–13). We chose 10, not 6: with
    one off per week, a limit of 6 blocks Sunday rotation and raised HARD conflicts on January 2027
    from 2 to 17.
  - **One general shift per day:** no shift times.
  - **Daily load limit:** default 3 brand-processes per person. "Incompatible shifts" means exceeding
    it, or being rostered on an approved-leave day.
- **Calendars:** each brand-process has its own operating weekdays and an "open on holidays" flag. The
  brief's three presets (365-day, holidays off, Sundays & holidays off) map onto this.
- **Holidays and comp-offs:** one editable company-wide holiday list. Working a holiday earns a
  comp-off valid for 30 days, and unused credits carry into the next month as a reminder.
- **Backups:** a backup must be trained on that brand-process (`BACKUP` assignment), working that day
  and under the load limit. The same pod is preferred, then the lightest load.
- **Priorities:** HARD constraints are never broken silently. SOFT ones (preferred day, Sunday fairness)
  are overridden only with a recorded reason. When two HARD rules collide, the manager decides.
- **Changes keep rosters current:** setup edits repair saved rosters automatically and keep manual
  edits. **Generate** rebuilds a month from scratch (the app asks first).
- **AI only advises:** it reads through the engine and can preview a leave, but cannot save anything.
- **Scope:** single company and timezone; no login (anyone with the URL is the operations manager);
  demo month January 2027, with nothing in the code tied to it.

---

## Tech stack and project structure

| Layer | Choice |
|---|---|
| App | Next.js 16 (App Router) + TypeScript, React 19 |
| UI | Tailwind CSS (no component library) |
| Database | Neon Postgres via Prisma 7 (`pg` driver adapter) |
| Hosting | Vercel (functions in Singapore, next to the database) |
| Tests | Vitest: 33 engine tests (scenarios + an output-identity check) |
| AI (optional) | Gemini API with function calling (plain `fetch`) |

```
prisma/              schema.prisma (data model), seed.ts (sample data), migrations
src/lib/engine/      the pure scheduling engine + tests   ← the core
src/lib/             DB bridge (load.ts), roster service, setup config, CSV, AI client and tools
src/app/             pages: dashboard, roster, changes, risk, fairness, copilot, setup
src/app/api/         JSON routes: roster, changes, setup, settings, ai
src/components/      roster grid, side panel, conflict panel, generic setup table/form
scripts/             dev checks: check-roster, preview-roster, fairness-check, benchmark
docs/                requirements, assumptions, architecture (full detail), plan
```

Full engine details (the cost table, data model and known limitations) are in
[`docs/architecture.md`](docs/architecture.md).

---

## Run it locally

Requirements: Node.js 20.9+ and a Postgres database (a free [Neon](https://neon.tech) project works).

```bash
git clone https://github.com/vivek-c29/Smart-Roster.git
cd Smart-Roster
npm install
cp .env.example .env        # fill in the values below
npx prisma migrate deploy   # create the tables
npx prisma db seed          # load the sample data
npm run dev                 # http://localhost:3000, then press "Generate roster"
```

| Variable | What |
|---|---|
| `DATABASE_URL` | Postgres connection string (Neon: the **pooled** one) |
| `DIRECT_URL` | Direct (non-pooled) connection string, used by migrations |
| `GEMINI_API_KEY` | Optional. Enables the AI copilot and "Explain" buttons ([Google AI Studio](https://aistudio.google.com)) |
| `GEMINI_MODEL` | Optional. Default `gemini-3.5-flash-lite` |

Useful commands:

```bash
npm test                                                         # engine tests
npm run build                                                    # production build
npx tsx scripts/check-roster.ts 2027-01                          # engine on real data, summary
npx tsx scripts/check-roster.ts 2027-01 --whatif A05 2027-01-13  # what-if from the terminal
npx tsx scripts/benchmark.ts                                     # speed for 32–400 made-up employees
npm run db:reset && npx prisma db seed                           # back to clean sample data
```

---

## Known limitations

- **One general shift per day:** no shift times.
- **No login:** anyone with the URL acts as the operations manager.
- **Greedy weekly-off search:** fast and explainable, but not guaranteed optimal. A constraint solver
  could replace the generator without changing the validator or UI.
- **Strict "6 days in a row":** allowed, but costly with one weekly off per week; the default is 10.
- **Whole-month saves:** each save rewrites the month, so two simultaneous editors means the last save wins.
- **AI depends on Gemini:** answers take about 10–20 s on the free tier. The app works fully without it.
