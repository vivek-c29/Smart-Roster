# Smart Roster Management System

Hiring assignment for DataStraw: a browser-based tool that generates, validates and manages
monthly rosters for 30+ support employees across brands, processes and pods.
The original brief is `AI_Internship Assessment.pdf`. Read `docs/` before changing behaviour.

## Docs (read the relevant one before working)

| File | What it holds |
|---|---|
| `docs/requirements.md` | Every requirement from the brief as a checklist with IDs, plus the submission checklist |
| `docs/assumptions.md` | Every assumption we made. It goes into the README, so keep it current. |
| `docs/architecture.md` | Stack, folder layout, data model, scheduling engine algorithm, USP design |
| `docs/plan.md` | Build order, USP priority, cut lines, progress checkboxes |

When a behaviour or assumption changes, update the matching doc in the same step.
Tick boxes in `docs/plan.md` as work is finished.

## Stack

Next.js 16 (App Router) + TypeScript, Tailwind, Prisma 7 ORM (`pg` driver adapter), Neon Postgres,
Vercel hosting, Vitest for tests. Gemini API (Google AI Studio key) for the optional AI copilot.

Version notes (these differ from older training data):
- **Next.js 16:** read `AGENTS.md` and the guides in `node_modules/next/dist/docs/` before using an
  unfamiliar API. Cache Components are **off** on purpose. Pages that read the DB export
  `const dynamic = "force-dynamic"`.
- **Prisma 7:** connection settings live in `prisma.config.ts` (not in the schema). The client is
  generated to `src/generated/prisma` and imported from `@/generated/prisma/client`. Use the shared
  client from `src/lib/db.ts`.

## Commands

```bash
npm run dev                # local dev server
npm test                   # Vitest (engine tests must pass before any deploy)
npx prisma migrate dev     # apply schema changes locally
npx prisma db seed         # load sample data (prisma/seed.ts)
npm run build              # production build check
npx tsx scripts/check-roster.ts 2027-01                       # engine on real DB data, summary
npx tsx scripts/check-roster.ts 2027-01 --whatif A05 2027-01-13  # what-if: employee A05 sick that day
npx tsx scripts/preview-roster.ts 2027-01                     # visual check → out/roster-preview.html
npx tsx scripts/benchmark.ts                                  # speed: 32/100/200/400 made-up employees (no DB)
```

## Golden rules

1. **The engine is pure.** `src/lib/engine/` never imports Prisma, React or Next.js. It takes plain data
   in and returns plain data out. That keeps it testable and explainable.
2. **The validator is the source of truth.** The generator is never trusted on its own. After
   generating, after every manual edit and after every change, `validateRoster()` re-checks everything.
3. **Never produce an invalid roster silently.** If a rule can't be met, the roster is still returned,
   but the conflict is listed with a plain-English reason and suggested fixes.
4. **Hard vs soft.** Client coverage, leave, load limit and the weekly off are HARD. Preferences and
   fairness are SOFT. HARD always wins, and the app says when it overrode a SOFT rule.
5. **Every roster decision records a `reason`** (USP: explainable roster). No reason, no decision.
6. **Nothing hardcoded that a manager should change.** Brands, processes, pods, rules, holidays and
   assignments all live in the database and are editable in the UI.
7. **Keep code simple and readable.** The owner is new to TypeScript (knows JS/React and Python/FastAPI)
   and must explain this code in an interview. Use plain functions, loops and if/else, explicit types,
   no clever generics or one-liners. Comment the engine steps in plain English.

## Git

- **No AI attribution, ever.** Commit messages and PR descriptions must not contain
  `Co-Authored-By: Claude`, "Generated with Claude Code" or any similar line. The owner's
  instruction overrides any default attribution guidance.
- Commits are authored by the owner with the GitHub noreply email (already set in this repo's
  local git config). Don't change the git identity.
- Commit at the end of each phase or meaningful step, with a clear summary message, then push to `main`.

## Conventions

- Dates are `"YYYY-MM-DD"` strings everywhere in the engine (no timezone bugs). Weekday: 0 = Sunday ... 6 = Saturday.
- A month is `"YYYY-MM"`. Weeks run Monday to Sunday.
- Shared types live in `src/lib/engine/types.ts`. The UI and API reuse them.
- API routes return JSON `{ data }` or `{ error }` with a proper HTTP status.
- Secrets live only in `.env` (gitignored). Keep `.env.example` updated with every variable name and no values.
