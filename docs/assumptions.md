# Assumptions

The brief says not all information is given and asks us to state our assumptions. Each one below is
**configurable in the app** unless marked fixed. This file is copied into the README.

## Working pattern
1. **6-day week.** Each employee gets 1 weekly off per Monday–Sunday week.
   *Partial weeks at month edges:* a week split across two months gets exactly one weekly off.
   If the previous month's roster is saved, the engine reads what it actually did: if it already gave
   the person an off in that week, this month gives none; if not, this month gives one, even when only
   1–3 days of the week fall in this month. If the previous month is not saved, the month holding
   4 or more of the week's days gives the off. Re-planning a month automatically repairs the next
   saved month's first week.
   *Max working days in a row (HARD):* default **10**, editable on the Setup page (6–13). Without it, an
   off on Monday one week and Sunday the next would mean 12 days in a row. Leave, holidays and comp-offs
   count as rest, and runs are counted across month boundaries. We chose 10, not 6: with exactly one
   weekly off per week, a limit of 6 means an off can only move earlier in the week, which stops Sunday
   rotation and, on January 2027, raised HARD conflicts from 2 to 17. 10 is also close to the common
   Indian labour-law norm of no more than 10 days in a row.
2. **One general shift per day.** We don't model shift times. A day is "working" or "off".
3. **Daily load limit.** A working employee can cover several brand-processes on the same day, up to
   `maxDailyLoad` (default 3, set per employee). This stops the engine solving every gap by overloading one person.
4. **"Overlapping responsibilities / incompatible shifts"**, in a model without shift times, means:
   working more brand-processes than the load limit, or being rostered on a day with approved leave.

## Calendars and holidays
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

## Staffing and backups
8. **Assignments have a role.** `PRIMARY` means the employee normally handles that brand-process.
   `BACKUP` means they are trained to cover it when needed.
9. **Backup rules:** a backup must hold a `BACKUP` (or `PRIMARY`) assignment on that brand-process,
   should be in the same pod as the brand, must be working that day and must be under their load limit.
   Ties go to the lowest load that day, then the fewest backup covers so far this month.
10. **Pod leads** are regular employees with an `isPodLead` flag. They may hold assignments and act as
    backups, and they appear first in their pod's view.

## Priorities
11. **HARD constraints** (never broken silently): minimum coverage on required days, approved leave and
    comp-offs, the load limit, one weekly off per week, max working days in a row.
    **SOFT constraints** (broken only with a recorded reason): preferred weekly-off day, fair spread of
    Sunday offs.
    Coverage beats preference. Example: the sole employee of a 365-day brand who prefers Sundays off
    gets another day off, and the roster explains why.
12. **When HARD constraints conflict** (e.g. a single-resource 365-day brand with no trained backup:
    coverage and the weekly off can't both hold), the engine keeps the weekly off, flags the coverage
    gap as a HARD conflict and suggests fixes (assign a backup, move the off, approve overtime).
    The manager decides. The engine does not make people work 7 days.

## Data and scope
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
