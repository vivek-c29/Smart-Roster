# Requirements

Condensed from `AI_Internship Assessment.pdf`. IDs are referenced in `docs/plan.md`.
Graders' stated priority: **reliable scheduling, accurate coverage and clear conflict detection over
UI polish or extra features.**

## A. Team, brand and process management
- [ ] A1 Supports 30+ employees, multiple brands, pods and processes (CS, ACC, NDR, Retention, ...)
- [ ] A2 One or more employees per brand. An employee can be on multiple brands or processes.
- [ ] A3 Pods, each with a pod lead
- [ ] A4 Add, edit and remove employees, brands, processes, pods and assignments from the UI (no code changes)
- [ ] A5 Sample data: ~80% of brands with 1 dedicated employee, the rest with 2 or 3. Multi-employee brands
      mostly split processes, plus at least one brand where 2 people share a process. Some processes need >1 person.

## B. Client-specific working rules
- [ ] B1 Calendar presets: 365-day / every day except public holidays / Sundays and public holidays off
- [ ] B2 Rules are per brand-process, so processes in the same brand can differ
- [ ] B3 Minimum staff per brand-process, with overrides for specific days
- [ ] B4 Different weekly-off patterns for employees on the same brand
- [ ] B5 A brand's operating calendar is separate from an employee's working schedule

## C. Monthly roster generation
- [ ] C1 Select a month and generate a roster for the whole team
- [ ] C2 Considers operating calendars, assignments, availability, weekly offs, holidays, leave,
      comp-offs, minimum staffing, multi-brand employees and preferences
- [ ] C3 Shows who is working, who is off and coverage status per brand-process per required day
- [ ] C4 Unsatisfiable requirements produce explained conflicts, never a silently invalid roster

## D. Conflict detection and validation
- [ ] D1 Required coverage with no available assigned employee
- [ ] D2 Overlapping responsibilities or incompatible shifts (overload, working while on leave; see assumptions)
- [ ] D3 Weekly off or leave clashing with required coverage
- [ ] D4 Insufficient staffing for a process on a day
- [ ] D5 One employee's change creating gaps across multiple brands
- [ ] D6 Rule or preference violations, labelled HARD (mandatory) or SOFT (preference)
- [ ] D7 Unresolvable conflicts clearly flagged for the manager

## E. Views and editing
- [ ] E1 Company-wide view
- [ ] E2 Pod-wise view
- [ ] E3 Brand-wise view (employees, processes, daily coverage)
- [ ] E4 Process-wise view
- [ ] E5 Employee-wise view (working days, weekly offs, holidays, leave)
- [ ] E6 Easy to see who works on a given day and whether each brand is covered
- [ ] E7 Manual edits to schedules and assignments, validated by the system

## F. Handling changes
- [ ] F1 After generation, a change (e.g. new leave) is flagged with the resulting gaps
- [ ] F2 Possible resolutions suggested (backup employees)
- [ ] F3 Multi-employee brand: checks whether the remaining staff still meet coverage
- [ ] F4 No full manual rebuild needed: repair only what is affected

## Optional (chosen: see `docs/plan.md` for USPs)
Fair weekly-off distribution · preference scheduling · auto-regeneration after changes · backup
recommendations · plan comparison · approval workflow · change notifications · CSV/Excel export ·
**AI explanations of conflicts** · **adding brands/pods/processes dynamically** (the last two are bolded in the brief)

## Submission checklist
- [ ] S1 Public deployed URL with realistic sample data
- [ ] S2 GitHub repo: source, README, setup instructions, `.env.example`.
      **Switch the repo from Private to Public before submitting.**
- [ ] S3 3–5 min demo video: generation, different brand schedules, conflict detection, handling a change
- [ ] S4 Approach note (solution, architecture, key decisions)
- [ ] S5 LinkedIn link (check it opens while logged out)
- [ ] S6 README section "Tell us how you think" answering:
  1. How are employees, brands, processes, pods and their relationships modelled?
  2. How is a roster generated and checked against constraints?
  3. Single-resource brands vs multi-employee brands?
  4. Sole employee of a brand unavailable on a required day: what happens?
  5. Conflicting requirements or insufficient staffing?
  6. What is automated and what stays under human control, and why?
  7. What would change if team and brands doubled?
  8. With one more week, what would be improved first?
- [ ] S7 Email to ozair.shaikh@datastraw.in and aryan.jaiswal@datastraw.in, CC talent@datastraw
      (likely `talent@datastraw.in`, confirm before sending). Subject:
      `Smart Roster Management System Assignment - <Full Name>`. Body: URL, repo, LinkedIn,
      2–3 sentence approach note.
