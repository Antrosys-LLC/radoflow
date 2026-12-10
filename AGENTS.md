# Working on RadoFlow

Attendance and payroll for Rado Dyeing & Textile. Everything is in Pakistan
Standard Time (`Asia/Karachi`) and Pakistani rupees.

## Before you change payroll or attendance logic

The money and hour calculations live in pure, tested modules. Run the tests —
they encode real decisions, not just coverage:

```bash
npm test
```

- `src/lib/payroll/` — rates, overtime, late penalties, net pay
- `src/lib/attendance/compute.ts` — turning punches into worked hours
- `src/lib/devices/zkteco/` — the K50 and MB460 wire protocols

Rules worth knowing before editing:

- **A monthly salary is a daily rate, not a take-home figure.** Base pay is
  `salary ÷ calendar days in the month × days actually worked`. Sundays are
  never working days, so nobody receives the full stated salary in any month.
  Absence is not a deduction; it is a day that was never earned.
- **Overtime is `daily rate ÷ 8`, derived from salary.** This is a deliberate
  exception to the rule below, added because it is how Rado actually pays. A
  raise does raise overtime with it.
- **Weekend and holiday rates are absolute rupees per hour, never multiples of
  basic pay.** A multiplier chains a premium to the base wage, so a raise
  silently inflates it and the two can never be negotiated apart.
- **`duty_hours` is what the salary covers, not the length of the shift.** A
  guard's twelve hours are all duty; an operator on the same twelve-hour shift
  is paid for eight, with the last four as overtime.
- **A contract firm is billed once, not per person.** The agreed amount lives
  on the department (`departments.contract_amount`) and becomes one row in
  `payroll_contract_items`. The firm's people produce no payroll item at all —
  `calculatePayroll` throws if one reaches it. Their attendance is still
  recorded so the office can check the firm's invoice against real hours.
- **Someone `payroll_exempt` is not on payroll at all.** Owners are filtered
  out of a run rather than priced at zero: a zero line states they earned
  nothing, which is a different claim from not being paid here.
- **Overtime stops at four hours a working day** (`pay_rules.ot_daily_cap_hours`).
  Hours past the ceiling are recorded but dropped, never moved into the duty
  bucket — paying them at the duty rate would reintroduce the uncapped cost the
  ceiling exists to prevent. Sundays are exempt: every Sunday hour is overtime.
- **A Sunday's duty hours count double** (the office's decision, 2026-12-08).
  A Sunday is still never a working day and earns no base pay, but its first
  `duty_hours` are paid at `2 × daily rate ÷ duty_hours` an hour — a full duty
  Sunday is two days — and only the hours past duty are overtime at
  `daily rate ÷ 8`, uncapped (`sundayPay` in `hours.ts`). Before this every
  Sunday hour was overtime at an eighth of the day.
- **An official holiday is paid like a Sunday** (the office's decision,
  2026-12-09): duty at double, the rest overtime, no base pay, no lateness
  (`isDoubleDutyDay`). This replaced the flat holiday rate. Somebody on no
  overtime still gets the doubled duty on a holiday.
- **Every off day is paid like a Sunday, and a Sunday the company opens is an
  ordinary day** (the office's decision, 2026-12-10). `isDoubleDutyDay` is any
  `off` day — the factory's Sunday or a Saturday given to one person — or a
  holiday: worked, duty counts double and the rest is overtime. A Sunday the
  calendar sets to `workday` earns one day like any workday, and nothing if
  missed (`countWorkingDays` skips off days, not Sundays).
- **An off Sunday is worth at least one duty salary, for everybody.** Spent at
  home it pays `daily rate` once — "Sunday x 1" on the payslip (`PAID_OFF`
  line, `paidOffDates` in `hours.ts`) and on the attendance screens. Someone
  marked `profiles.paid_off_days` is paid the same for every other off day too
  (a Saturday given to them). Worked, it is the ordinary double above, not
  three days; `PAID_OFF` only tops up a short shift whose double comes to less
  than the day at home. An off day spent at home has no attendance row, so
  callers pass `offDates` from `off_dates()` (`readOffDates`, read for
  everyone). A fixed salary already covers it. A Sunday the company opened is
  a workday: paid for what was worked, nothing if missed.
- **Two duties on one date are marked by hand, never guessed** (the office's
  decision for one person's 24-hour stays, 2026-12-09). `[double duty]` in an
  attendance day's note makes that date's duty twice as long: a working day pays
  the second duty on top of the day (`secondDutyHours`), a Sunday or holiday
  doubles both, and no overtime starts until both are done. A long day without
  the mark is still capped and flagged as before. Set `is_manual` with it so a
  recompute does not wipe the note.
- **`flexible_hours` means no in or out time is enforced.** Lateness is never
  recorded for that person, whatever shift they are rostered to. Hours and
  overtime are still counted from the punches.
- **Net pay can never be negative.** Withholding is capped at gross earnings.
- **There are three ways to be paid a monthly salary**, and the WORKERS LIST's
  last column says which. On a shift (the default), a day attended is a day
  earned however short. `requires_attendance = false` is a fixed salary: the whole monthly salary in every
  run, whatever part of the month it covers (the office's decision, 2026-10-28;
  it used to be prorated by `PayrollInput.periodDays`).
  `flexible_hours` is paid for completing the duty hours whenever they are
  worked: a day earns `min(1, hours ÷ duty)` (`creditedDays`), and is never late.
  **The workers list's NO TIME LIMIT and No Attd. are the second kind** — a
  fixed salary, `requires_attendance = false` and `flexible_hours = true`, no
  shift. Marking them flexible alone prorates the salary by punches (a purchaser
  on 102,850 was paid 12,707 for seven check-ins) and leaves them out of the run
  entirely if they never punched. `scripts/apply-duty-rules.mjs` sets each
  person from the sheet; `scripts/make-department-flexible.mjs` is a blunt
  department-wide tool and ignores the sheet's per-person rule.
- **A fixed salary with overtime off is the salary and nothing else** (the
  office's decision, 2026-12-10). `requires_attendance = false` with
  `overtime_eligible = false` (the imam, the GM, everyone the sheet marks No
  Attd. or No Time Limit) prices no day at all: no Sunday, overtime, holiday,
  second duty or lateness. Their punches are still recorded and counted. A
  fixed salary with overtime on (Shahid Hussain) keeps the extras on top.
- **A pay run is priced at the salary a profile held when it ran.** Changing a
  salary does not move an existing run; recalculate it.
- **An approved or paid payslip is never repriced.** Recalculating a period
  skips anybody whose `payroll_items` row is `approved`, `paid` or has
  `paid_at` — figures, status, note and loan installments stay as they were,
  and their stored totals are counted in the period's (`kept` in
  `RunSummary`). To reprice one, set it back to `review` first.
- **Every read over the whole factory is batched** (`selectInBatches` /
  `selectAllInBatches`). A single `.in()` over four hundred ids is refused by
  PostgREST and comes back as no rows — which is how every download once
  showed a factory of zeros.

The reasoning behind the pay model is in
`docs/superpowers/specs/2026-08-25-duty-hours-and-salary-formula-design.md`.

## The terminals hold one roster between them

Three MB460s are on the wall — a check-in gate, a check-out gate and the
kitchen counter — and a person enrolled on any one of them reaches the other
two on their own. Rules worth knowing before touching that path:

- **A terminal is a replica, not an original.** It is authoritative about one
  thing only: the template it just captured, because it owns the sensor.
  RadoFlow holds the master copy in `person_biometrics`, which is what makes a
  replaced terminal recoverable without re-scanning the factory.
- **The fan-out lives in database triggers**, not in the route that received
  the upload — there are three ways a person can change (a terminal push, the
  on-site agent's pull, an office edit) and a trigger covers all three by
  construction. See `app.fan_out_person` in `20260913090000`.
- **`source_device_id` is how the loop is broken.** A template is never queued
  back to the terminal that captured it; that box would apply it, re-upload it,
  and trigger the fan-out again.
- **Templates are replayed byte for byte**, in the dialect the enrolling
  terminal spoke (`FP` or `BIODATA`). Never re-serialise one from parsed
  fields — a firmware field this code has not heard of would be dropped, and
  the receiving terminal accepts a corrupted template without complaining.
- **A person's enrolment number is `profiles.device_pin`, and it is the same
  on every terminal.** A terminal stores the user id as a number; anything else
  is silently truncated, which is how `RD-2070` became `2070` and dropped its
  punches. `scripts/fix-terminal-ids.ts` exists because of that.
- **What a punch means comes from the terminal, not the record.** The MB460 has
  no in/out keys and stamps every record state 0, so `devices.direction`
  overrides it — which door the box is bolted beside is a fact about the
  installation. `devices.purpose = 'canteen'` branches earlier still: a kitchen
  scan becomes a meal claim and never an attendance punch, or walking past the
  lunch counter would pay somebody for eating.
- **A deletion on a terminal clears the hardware, never the person.** Their
  attendance and unpaid payroll lines are records of work that happened, and a
  supervisor pressing DELETE on a wall-mounted box is not a decision about
  employment.
- **Only active staff are ever pushed to a terminal.** The check lives in
  `app.push_person_to_device`, the one point every enrolment passes through, so
  the triggers and the resync button inherit it and no future caller has to
  remember. Suspending or terminating somebody withdraws them from all three
  boxes; making them active again puts them back. Their templates survive a
  suspension — reinstatement is a status change, not four hundred re-scans —
  and that is only safe because nothing can push a non-active person.
- **A terminal is only ever sent what it lacks.** `device_inventory` holds one
  row per user record and one per finger on each terminal, filled from its own
  roster uploads and from every instruction it confirms. `app.queue_device_command`
  refuses a finger the target already holds, in any version, and a relayed
  user record for a PIN it already has. Office changes to a RadoFlow person's
  name, privilege or card still go through — but only when the office is what
  changed. A finger or face fanning out from the terminal that captured it
  (`app.fan_out_biometric`) sends the person's user record only to a terminal
  that does not hold the PIN; one that already has them keeps its name and
  card. That is the third argument to `push_person_to_device`, and every other
  caller leaves it at its default. This is what the factory asked for, and it
  is also what makes an echo harmless.
- **Uploads must be fast and idempotent.** A terminal reads a slow reply as a
  failure and resends the whole roster; on the first live day that happened
  every thirty-five seconds for ten minutes. `applyRosterUpload` plans in
  memory (`roster-plan.ts`) and writes in bulk. Keep it that way.
- **Merging rosters is `reconcile_rosters(order)`.** It queues each terminal's
  gaps, taking the version from the terminal earliest in `order`, users before
  fingers, never copying suspended or terminated people. Run it only once every
  terminal's inventory is complete. `merge_terminal_rosters()` is the same
  thing behind the permission check, in check-in, check-out, kitchen order —
  that is what the button on the devices screen calls.
- **An administrator is the one exception to the additive rule.** Privilege is
  learned upward only: a terminal reporting somebody as `Pri=0` when RadoFlow
  holds them at 14 is describing its own drift, not a demotion, and it is sent
  a correction rather than believed. Nothing else about them moves — the
  correction is that terminal's _own_ record with only `Pri` rewritten, because
  PIN 1 is one person under two names on the two gates and restoring their menu
  access must not rename them on either. Both halves matter: `adminCorrections`
  in `roster-plan.ts` catches it on every upload, `app.restore_administrators`
  at the end of a merge catches a box that is not going to upload. A terminal
  left with no administrator opens its menu to whoever presses the button.
- **The kitchen is a peer again** (`devices.sync_role = 'peer'`, migration
  `20261011090000`). It was receive-only from `20260923090000` so its long
  tail of people would not be copied to the gates; the office wanted people
  enrolled there to reach the gates, so it now sends as well as receives. The
  mechanism is still there: set a terminal to `receive_only` and it is sent
  everything the peers hold while nothing on it is merged, relayed, fanned out
  or deleted elsewhere (`reconcile_rosters`, `app.fan_out_person`,
  `fan_out_removal_from_device`, `planRosterUpload`'s `sourceReceivesOnly`).
  Note what peer means for DELETE: removing someone on the kitchen counter
  removes them from the gates too.
- **A person on a terminal but not in RadoFlow can't be counted.** Their scans
  come back as an unknown person. `scripts/add-people-from-terminal.mjs`
  makes a profile for each (PIN = enrolment number); thousands-range PINs are
  skipped because the factory renumbered those to their last three digits.
- **An edit made on a gate reaches the others** (`app.propagate_roster_edits`,
  migration `20260924090000`). "Only sent what it lacks" governs slots a
  terminal has never held; it does not freeze a record that was edited. A roster
  upload is compared with the inventory as it stood (`applyRosterUpload` calls
  it before writing): a changed name or card is written onto each other
  terminal's own record, a changed finger or face replaces the old template.
  Not an edit: a terminal that was never touched, whatever it disagrees about;
  anything on the kitchen; an administrator's name (PIN 1 and 2 stay two
  names) — and a privilege only ever goes up. Fails soft: a slot whose check
  errored is left out of the inventory write so it is found again.
- **Pull mode is the kill switch.** Setting every terminal's `mode` to `pull`
  stops all fan-out and relays without a deploy; punches and meals still
  record, and queued instructions are still delivered.
- **What terminals send is kept** in `device_uploads` (excerpts) and
  `device_commands.result_raw`. Read those before guessing at firmware.

Setup and troubleshooting: [TERMINALS-THREE-MACHINE-SETUP.md](TERMINALS-THREE-MACHINE-SETUP.md).

## Access changes force a re-login

Permissions are resolved once per request from the session. Changing someone's
role stamps `profiles.roles_changed_at`, and any token issued before that stamp
is refused — the person is sent to `/auth/reauth`, signed out, and must sign in
again. Without this, a demotion would not reach them until they happened to log
out. Redirect stale sessions to `/auth/reauth`, never straight to `/login`: the
middleware bounces anyone holding a valid cookie away from the login page.

## Leadership, and who waits for approval

- **C-Level is the `ceo` role, renamed; owners are the `owner` role.** Arham
  Sethi and Ghaffar Sethi hold `owner` — unrestricted, and the only people
  besides Antrosys who give or take away C-Level, owner or Antrosys roles.
  C-Level holds every permission except `access.manage` and is not
  `is_superuser`. The line is held in `app.guard_leadership_roles` on
  `user_roles`; `setUserRole` only words the refusal.
- **Leadership never queues.** `needsApproval` is false for owner, C-Level and
  Antrosys (`isLeadership`). Everybody else's pay, calendar and attendance
  changes wait in `change_requests`.
- **A decision can be undone for an hour.** Approving stores what the row held
  (`previous_values`, or `created_row`) and undo writes exactly that back. A
  requester may withdraw, and restore within the hour; the trigger
  `app.guard_change_request_requester` stops them editing what the approver
  reads.

## Shifts follow the floor

Day 08:00–16:00 with overtime to 20:00; night 20:00–04:00 with overtime to
08:00 (`shifts.overtime_until`). After `shifts.auto_switch_after_days` attended
days in a row that all started on the other shift, a person is moved to it
(`followShifts`, after the day is recomputed) unless
`profiles.shift_follows_attendance` is off. A night worker's punch between
05:00 and 10:00 belongs to the previous night while an evening check-in is
open (`creditWorkDates`) — otherwise overtime would split one night into two
dates. Both fail soft: a punch is never refused because the roster was unread.

**The live board is the floor at this minute, not the roster.** A check-in with
no check-out in the last sixteen hours is that person working now, on the date
it belongs to, whatever shift they are rostered to — at 08:15 that is the night
shift still in overtime and the day shift that has just arrived, and a
supervisor covering a night off his own roster is on the board the moment he
scans. Past sixteen hours it is a missed check-out, not a man on the floor.
Only when nothing is open does the roster decide, on the shift's own date —
yesterday's, for a shift that crossed midnight. **The gates, not the position, say who left.** A check-out gate scan closes the
person's open check-in and is filed under *that* day (`check-out-dates.ts`,
`creditCheckOuts`), whatever the roster says; a day whose punches all came from
gates is paired by their declared direction (`splitByDeclaredDirection`), so a
double tap on the way in cannot flip the pairing, and a day with only
check-outs is not an arrival. Before this, a night worker the roster still had
on days left at 07:53 and the scan became the first punch of a new day —
"working" for sixteen hours. `scripts/repair-open-check-ins.ts` repairs stored
days (dry by default). The view also refuses an open check-in whose person's
latest scan is a check-out (20261018090000). The rule is written twice, in
the `live_attendance` view (20260922090000) and in `liveWorkDate`
(`src/lib/attendance/shift-now.ts`) for the dashboard's own card; change both
together or the two screens will disagree about the same person.

## The salary ledger

The office sheet's ADVANCE, ADVANCE, LOAN DED. and SUITE DED. columns are
`salary_adjustments` (one figure, one person, one month) and `employee_loans`.
The payroll run turns them into payslip components with fixed codes
(`LEDGER_CODES`), and the register reads its columns back out by code. A loan's
balance is never stored: it is the principal less `loan_recoveries`, one
payroll line per loan per month, replaced on a re-run so an installment is
never taken twice. A short month takes the shortfall off loan lines first.

## The canteen's menu

A meal costs the dishes on its day's menu added together
(`src/lib/canteen/menu.ts`). The office keeps a weekly schedule
(`canteen_menu_weekly`) and a date's own menu (`canteen_menu_days`), which
replaces the schedule for that date, and `canteen_menu_no_meal` marks a date
that serves nothing. Nothing moves on its own — Sunday is off in the working
calendar yet has a meal, so a calendar-driven swap would be wrong every week.
Moving a meal ("Monday none, Thursday chicken") is a no-meal row on one date and
that date's dishes on the other (`moveMeal`). A day with no menu falls back to
the stamped flat price. Everybody eats once per serving day
(`meal_claims.served_on`), with a one-meal person also refused inside eight
hours either side; `profiles.meals_per_day`, else `departments.meals_per_day`,
raises the day's limit for a contract firm's people, and
`app.enforce_meal_interval` counts against it (migration `20261023090000`). It
was once per rolling 24 hours, which refused a next-day lunch eaten twenty
minutes earlier than the day before: fed, and not counted. A canteen replay is
cheap because `ingestMealScans` skips scans `meal_scan_log` already holds
before the per-scan path.

## A number that two people have held

The workers list sometimes gives one roll to two people. The row with a joining
date is the new joiner; the row without one resigned on that date. Everything
the number recorded before the date is the old person's and everything from the
date on is the new one's. `scripts/apply-workers-list.mjs` applies this: it ends
the old person (`terminated`, `left_on` = the date, no terminal number, code
`OLD-<LETTERS>`), gives the number and code to the new person, moves punches,
meals and `device_enrollments` dated from the date, and drops the old person's
attendance days from then on, which `scripts/recompute-days.ts` rebuilds for the
new one. The terminals follow through the identity triggers (delete the number,
enrol it again under the new name); a new joiner's fingers are enrolled afresh.

- **Both people are paid their own days.** A pay run includes anyone who resigned
  inside the period (`status = terminated`, `left_on` on or after the period
  start). Attendance-based staff are paid for the days they worked, so each of
  the two gets exactly theirs. A fixed salary is cut for a month somebody did not
  stay (`employedDaysInMonth`): from `profiles.salary_from` (set by the add-user
  form from the joining date typed; null = whole month) up to the day before
  `left_on`, so the pair together are paid one month, never a day twice. Do not
  use `joined_on` for this — for most of the factory it is just the day the
  record was imported.
- **`employee_code` must carry no digits for anyone without a terminal number**
  (`NA-ASIF`, `OLD-MADNANASGHAR`). `app.assign_device_pin` derives a number from
  the digits of a code, so `OLD-54` would hand the number straight back.
- **Nobody above 493 is on the machines, except Umar (10000).** People the sheet
  gives no number stay in RadoFlow for pay and are deleted from the terminals.
  The script ends by queueing a delete for every user above 493 that a terminal
  reports holding.
- A second row with no roll and "HOUSE RENT" as its designation is the same
  person's house rent, added to their salary, not another person.

## Downloads

Every PDF and workbook closes on one sentence and nothing else — `This document
is electronically generated by an automated system for Rado Dyeing & Textile;
therefore, an official seal or signature is not required.` (`MACHINE_NOTICE`).
It replaced a footer carrying the period, the Sunday rule and a
"computer-generated" line, and the three signature rules a payslip used to
print: nobody signs these, and the period is already in the letterhead. Every
page is also watermarked with the factory's mark, painted through a fill alpha
(`Page.watermark`, `WATERMARK_ALPHA`) so it never competes with a figure.
Every PDF and workbook carries the Rado letterhead and mark
(`src/lib/export/brand-logo.ts`, generated from `public/`). Worksheet elements
must stay in schema order — `autoFilter` before `mergeCells` before the print
settings before `drawing` — or Excel "repairs" the file. The tests pin it.

## Access control

Permissions live in the database, not in the code. A role's capabilities are
rows in `role_permissions`, and RLS policies call `app.has_permission()`. Hiding
a button in React is a courtesy; the policy is what actually protects the data.

Roles flagged `is_superuser` (Admin, CEO) bypass every check.

## Local development

```bash
npm run db:start     # Supabase in Docker
npm run db:reset     # apply migrations + seed
npm run dev
```

Demo accounts sign in with their CNIC and the password `antrosys123`. Never run `supabase/seed.sql`
against production.

## Deployment

See [DEPLOYMENT.md](DEPLOYMENT.md) and [TERMINALS-SETUP.md](TERMINALS-SETUP.md) — particularly the note on why a clean build
can still return "Internal Server Error", and why the biometric terminals
cannot be polled from a cloud host.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
