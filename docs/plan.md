# Build Plan (1 day)

Rules: engine before UI · deploy in the first hour · cut extras, never requirements.
Requirement IDs refer to `docs/requirements.md`.

## Phase 0: Setup (owner, ~30 min)
- [ ] GitHub account and empty repo
- [ ] Vercel account linked to GitHub
- [x] Neon project created, connection strings in `.env`
- [x] Gemini API key (only needed for USP 4; switched from Claude because no Claude API credits)

## Phase 1: Skeleton and data (~1 h)
- [x] Next.js 16 + TS + Tailwind + Prisma 7 + Vitest scaffold, `.env.example`, `.gitignore`
      (shadcn deferred to Phase 3, added only if needed)
- [x] `schema.prisma` per `docs/architecture.md`, initial migration applied to Neon
- [x] `seed.ts`: 32 employees, 4 pods, 22 brands (18 single = 82%), mixed calendars, 2027 holidays,
      January leaves, demo cases (Glowify sole 365-day agent with no backup, FitFuel 3-person,
      SnapKart shared CS with a Monday override, Ananya across 2 brands)
- [x] Production build passes and the home page reads live DB counts
- [ ] First deploy to Vercel with the seeded Neon database (S1 de-risked)

## Phase 2: Engine (~2.5 h), the core of the grade
- [x] calendar, availability, weeklyOff, assign, validate (C1–C4, D1–D7)
- [x] Scenario tests (18 passing): sole agent on a 365-day brand · one of three absent · two of three
      absent · leave on a required day · holiday on open vs closed process · preference overridden by
      coverage · overload / not-trained / no-rest after manual edit · one-click fix · determinism
- [x] `repair` and `previewChange` (F1–F4), incl. moving a backup's off to cover and keeping locked edits
- [x] `analyzeRisk` (USP 3 engine side), `editEntry`, `applySuggestion` (USP 2 engine side)
- [x] `src/lib/load.ts` (DB ↔ engine) and `scripts/check-roster.ts`. On the real Jan 2027 data:
      992 entries in ~0.3 s, 109 backup covers, 6 HARD conflicts (all genuine: Glowify Sundays,
      LittleSprout during Ananya's leave)

## Phase 3: UI (~3 h)
- [x] Generic EntityTable/EntityForm → setup pages for all entities and rules (A4, B1–B4)
- [x] Dashboard: month picker, Generate, coverage health, conflict summary
- [x] RosterGrid with Group-by: company/pod/brand/process/employee (E1–E6), coverage row per brand-process
- [x] Cell edit → validate → conflict panel updates (E7)
- [x] Change flow: add leave → gaps shown → ranked backups → apply (F1–F3)
- [x] Setup edits auto-repair saved rosters (F4); verified in the browser: why panel, coverage panel,
      day view, Group-by, edit form; via API: generate, edit, what-if, apply, train-backup fix

## Phase 4: USPs (~2–3 h, in this order)
- [x] USP 1 Explainable cells ("why" popover)
- [x] USP 2 What-if preview and one-click fix
- [x] USP 3 Risk report with cross-training suggestions (+ people risk: what breaks if X is away)
- [x] USP 5 Sunday-off fairness and CSV export (fairness report found and fixed a rotation gap:
      Sunday-seekers with 0 Sundays on Jan 2027 went 3 → 1; HARD unchanged at 6)
- [x] USP 4 AI copilot and "Explain conflict" (Gemini, read-only tools, Apply stays with the manager)

**Cut order if behind:** USP 4 → USP 3 → USP 5. Never cut Phases 1–3, USP 1 or the deploy.

## Month-generic fixes (after the "is it hardcoded to January?" review)
- [x] Pages default to next month / latest saved roster (`src/lib/month.ts`), no hardcoded `2027-01`;
      the risk page no longer names a month
- [x] Seed: 2028 holidays added (takes effect after the next reseed)
- [x] Cross-month continuity (`engine/continuity.ts`): the split first week uses what last month's
      saved roster actually did; comp-offs earned last month carry over as INFO reminders; saving a
      month repairs the next saved month. 6 new tests (27 total)

## Phase 4b: Hardening (optional, ~1.5–2 h). Start ONLY after Phases 1–4 are done
Found in the engine review (benchmark and details in `docs/architecture.md` → "Performance and known
limitations"). Not required by the brief. If there is no time, skip it and describe both items as
future work in README answers 7 and 8 instead.
- [ ] H1 **Speed: build lookups once instead of scanning everyone** (~1 h). Index "who covers
      brand-process X on date Y", leaves by employee, overrides by brand-process and employees by pod,
      then use them in `validate.ts` (coverage check), `assign.ts` (`countCovering`), `weeklyOff.ts`
      (pod crowding), `context.ts` (`approvedLeaveOn`) and `calendar.ts` (`requiredStaff`).
      Pure refactor: same output. All tests must still pass, plus a test that the output is identical
      before and after. Target: 1,000 employees in under 1 s (now about 35 s, projected).
- [ ] H2 **Rule: max consecutive working days** (~30–45 min). Today, an off on Monday one week and
      Sunday the next means 12 days in a row. Add a configurable limit (default 6) as a cost in
      `weeklyOff.ts` and a HARD check in `validate.ts`, and update `docs/assumptions.md` (#1) to say
      it is now enforced. Add a test.
- [ ] H3 Re-run the benchmark (synthetic 32 / 100 / 200 / 400 / 1,000 employees) and put the
      before/after table in the README (answer 7).

## Phase 5: Ship (~2 h)
- [x] Final deploy and smoke test on the live URL (fresh browser)
- [x] README: overview, setup, assumptions (from `docs/assumptions.md`), architecture, "Tell us how you think" (S6)
      (links and screenshots still to add: live URL, video, LinkedIn; screenshots after the DB reset)
- [ ] Approach note (S4)
- [ ] Engine walkthrough with the owner, then interview Q&A prep
- [ ] Demo script → owner records a 3–5 min video (S3)
- [ ] Email sent (S5, S7)

## Demo script outline (for S3)
1. Problem in 20 s → setup data (pods, brands, rules) → Generate January 2027
2. Different brand schedules: a 365-day CS vs a Sundays-off ACC in the same brand; Republic Day handling
3. Conflicts: a sole-agent gap with its explanation and suggested backup
4. A change: mark someone on leave → what-if diff → apply backup → validated
5. USPs: "why" popover, risk report, AI copilot (if built)
