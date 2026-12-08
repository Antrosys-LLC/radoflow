import type { ReactNode } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowLeft,
  CalendarDays,
  Clock,
  NotebookPen,
  ScrollText,
  TriangleAlert,
  Users,
} from "lucide-react";

import { ATTENDANCE_REFRESH_SECONDS, AutoRefresh } from "@/components/auto-refresh";
import { ExportButtons } from "@/components/export-buttons";
import { Fill } from "@/components/fill";
import { Latin } from "@/components/latin";
import {
  canteenCardDepartmentIds,
  withoutCanteenCards,
  withoutCardDepartments,
} from "@/lib/people/canteen-cards";
import { matchesPerson } from "@/lib/people/match";
import { AskAbout } from "@/components/assistant/ask-about";
import { Card, SectionTitle } from "@/components/ui-kit";
import { CorrectDayButton } from "./correct-day";
import { requireAnyPermission } from "@/lib/auth/session";
import { dictionaryFor, type Dictionary } from "@/lib/i18n";
import {
  countWorkingDays,
  dailyRate,
  isSunday,
  overtimeRate,
  roundMoney,
  splitDayHours,
  isDoubleDutyNote,
  secondDutyHours,
  sundayPay,
} from "@/lib/payroll/hours";
import { calculateLatePenalties } from "@/lib/payroll/late";
import { toLateTier } from "@/lib/payroll/mappers";
import {
  DEFAULT_PAY_RULE,
  type AttendanceDay,
  type AttendanceStatus,
  type DayType,
  type HourBuckets,
} from "@/lib/payroll/types";
import { SchemaOutOfDate } from "@/components/schema-out-of-date";
import { selectAllInBatches } from "@/lib/supabase/in-batches";
import { isSchemaOutOfDate } from "@/lib/supabase/schema-error";
import { createClient } from "@/lib/supabase/server";
import { clockTime, formatHours, formatTime, todayInPakistan } from "@/lib/time";
import { cn } from "@/lib/utils";

import { ApproveRange } from "./approve-range";
import { LogDownload } from "./log-download";

export const metadata: Metadata = {
  title: { absolute: "Attendance Log | Rado Dyeing and Textile" },
  description: "Every check-in, check-out and the pay it produces, by person or department.",
};

export const dynamic = "force-dynamic";

/**
 * The audit trail behind a payslip.
 *
 * The live board answers "who is here now". This answers the question that
 * follows a disputed payslip — "which days did you count, and what did each one
 * pay" — and scales from one person to the whole factory.
 *
 * Two views, chosen by what is asked for rather than by a toggle: pick one
 * person and you get their days; pick departments and you get a row per person,
 * each linking through to their days. Nobody wants ten thousand day rows.
 *
 * Every figure is recomputed here from the same functions payroll uses rather
 * than read from stored columns, so this screen and the run cannot drift apart.
 */

/** The default window: the month so far. */
function defaultRange(): { from: string; to: string } {
  const today = todayInPakistan();
  return { from: `${today.slice(0, 7)}-01`, to: today };
}

const money = (value: number) =>
  value.toLocaleString("en-PK", { maximumFractionDigits: 0, minimumFractionDigits: 0 });

/**
 * A stored `attendance_status` in the reader's language.
 *
 * All seven members are read from `status.attendance`, which is where every
 * other database enum's values live too. They used to be split across
 * `common` and this screen's own group, which left one enum wearing labels in
 * two shapes; the words were the same in all three languages, so they are now
 * one set.
 *
 * Typed `Record<AttendanceStatus, …>` so that adding a member to the enum is a
 * typecheck error here rather than a raw `special_leave` appearing in a cell.
 * An unrecognised value still renders as itself: a bare enum name is ugly, but
 * it is the truth, and a wrong label on an attendance day is not.
 */
function statusLabel(t: Dictionary, status: string | null): string {
  const labels: Record<AttendanceStatus, string> = t.status.attendance;

  const stored = status ?? "pending";
  return labels[stored as AttendanceStatus] ?? stored;
}

/**
 * One stored attendance day.
 *
 * Named rather than inferred from the query: the empty-cohort branch returns a
 * literal `[]`, which infers as `never[]` and makes every field below an error
 * that has nothing to do with the actual shape.
 */
interface DayRow {
  id: string;
  profile_id: string;
  work_date: string;
  first_in: string | null;
  last_out: string | null;
  regular_hours: number;
  day_type: DayType | null;
  status: string | null;
  minutes_late: number;
  is_late: boolean;
  is_manual: boolean;
  note: string | null;
  locked: boolean;
  approved_by: string | null;
  approved_at: string | null;
  hours_are_final: boolean;
}

/**
 * What the register reads, and what it settles for.
 *
 * Two lists rather than one, because the approval columns arrive with a
 * migration and this screen has to work on both sides of it. See the read
 * below.
 */
const COLUMNS_BEFORE_APPROVALS =
  "id, profile_id, work_date, first_in, last_out, regular_hours, day_type, status, minutes_late, is_late, is_manual, locked, hours_are_final, note";

const FULL_COLUMNS = `${COLUMNS_BEFORE_APPROVALS}, approved_by, approved_at`;

/** One person's days, already split into the buckets payroll would pay. */
interface Summary {
  rows: DayRow[];
  asDays: AttendanceDay[];
  buckets: HourBuckets[];
  workingDays: number;
  /** Weekday overtime only — Sunday hours are counted apart. */
  overtime: number;
  clocked: number;
  late: number;
  /** Pay for each part, so the screen can show them one by one. */
  workingPay: number;
  sundayDays: number;
  /** Sunday, off-day and holiday hours worked. */
  sundayHours: number;
  sundayPay: number;
  overtimePay: number;
  lateAmount: number;
}

/** The parts of a person's arrangement that price their days. */
interface PayTerms {
  monthlySalary: number;
  contractor: boolean;
  flexible: boolean;
  weekendRate: number | null;
  holidayRate: number | null;
}

interface CohortPerson {
  id: string;
  full_name: string;
  employee_code: string;
  department_id: string | null;
  duty_hours: number;
  monthly_salary: number;
  worker_type: string;
  flexible_hours?: boolean | null;
  weekend_hourly_rate?: number | null;
  holiday_hourly_rate?: number | null;
}

const amount = (value: number) => (value > 0 ? `Rs ${money(value)}` : "—");

export default async function AttendanceLogPage({
  searchParams,
}: {
  searchParams: Promise<{
    from?: string;
    to?: string;
    person?: string;
    dept?: string | string[];
    q?: string;
    view?: string;
  }>;
}) {
  const session = await requireAnyPermission(["attendance.view", "attendance.view.all"]);
  const t = dictionaryFor(session.profile.language);
  const params = await searchParams;
  const supabase = await createClient();

  const fallback = defaultRange();
  const from = params.from || fallback.from;
  const to = params.to || fallback.to;

  /*
   * Seeing anyone else's log is a separate capability from seeing your own.
   * A manager with plain attendance.view is held to their own record here;
   * the row-level policies enforce the same thing underneath, so this only
   * decides whether the filters are worth showing.
   */
  const canSeeEveryone = session.isSuperuser || session.permissions.has("attendance.view.all");
  const canApprove = session.permissions.has("attendance.approve");
  /*
   * Correcting a day is `attendance.edit` — the capability that exists for
   * exactly this and the reason a manager holds it. Whether the correction
   * takes effect at once or waits for a director is the action's decision, not
   * this one: the button looks the same either way, and the picker inside it
   * says which is happening.
   */
  const canCorrect =
    session.isSuperuser ||
    session.permissions.has("attendance.edit") ||
    session.permissions.has("attendance.edit.all");

  const selectedDepts = params.dept
    ? Array.isArray(params.dept)
      ? params.dept
      : [params.dept]
    : [];

  const [{ data: allDepartments }, { data: allStaff }, cardDepartments] = await Promise.all([
    supabase.from("departments").select("id, name").order("name"),
    supabase
      .from("profiles")
      .select(
        "id, full_name, employee_code, department_id, duty_hours, monthly_salary, worker_type, requires_attendance, flexible_hours, weekend_hourly_rate, holiday_hourly_rate",
      )
      .eq("status", "active")
      .order("full_name"),
    canteenCardDepartmentIds(supabase),
  ]);

  // Kitchen cards are counted at the canteen, not here.
  const departments = withoutCardDepartments(allDepartments ?? [], cardDepartments);
  const staff = withoutCanteenCards(allStaff ?? [], cardDepartments);

  const allPeople = staff ?? [];
  const deptName = new Map((departments ?? []).map((d) => [d.id, d.name]));

  // Without the wider permission the only log on offer is your own.
  const visible = canSeeEveryone ? allPeople : allPeople.filter((p) => p.id === session.userId);

  const byDept =
    selectedDepts.length > 0
      ? visible.filter((p) => p.department_id && selectedDepts.includes(p.department_id))
      : visible;

  const scoped = byDept.filter((p) => matchesPerson(p, params.q ?? ""));

  const personId = params.person || (canSeeEveryone ? "" : session.userId);
  const person = personId ? allPeople.find((p) => p.id === personId) : undefined;

  // One person → their days. Otherwise → a row per person in scope.
  const cohort = person ? [person] : scoped;
  const cohortIds = cohort.map((p) => p.id);

  /*
   * The period's attendance — batched by id, and paged.
   *
   * Paged because a PostgREST reply stops at a thousand rows without saying
   * so: four hundred people over a nine-day range fits, the same four hundred
   * over a month does not, and the half that fell off the end would be drawn
   * as a floor that never clocked in.
   */
  const read = (columns: string) =>
    selectAllInBatches<DayRow>(
      cohortIds,
      (ids, first, last) =>
        supabase
          .from("attendance_days")
          .select(columns)
          .in("profile_id", ids)
          .gte("work_date", from)
          .lte("work_date", to)
          .order("profile_id")
          .order("work_date")
          .range(first, last)
          .overrideTypes<DayRow[]>(),
      `Could not read attendance for ${from} to ${to}`,
    );

  /*
   * `approved_by` and `approved_at` arrive with a migration that is applied by
   * hand, so there is a real window in which this screen asks for two columns
   * the database has not got yet.
   *
   * The register is the point of the screen; who signed a day off is a detail
   * on top of it. Losing the whole thing over the detail — which is what an
   * unhandled error does, and what the "something went wrong" boundary reports
   * it as — is the wrong trade. So the read falls back to the columns that
   * have always existed and the screen carries on without the approval marks.
   * Only if that read fails too is there really nothing to show.
   */
  let batched: DayRow[];
  try {
    batched = await read(FULL_COLUMNS);
  } catch (error) {
    if (!isSchemaOutOfDate(error)) throw error;
    try {
      batched = (await read(COLUMNS_BEFORE_APPROVALS)).map((row) => ({
        ...row,
        approved_by: null,
        approved_at: null,
      }));
    } catch (fallbackError) {
      if (!isSchemaOutOfDate(fallbackError)) throw fallbackError;
      return (
        <SchemaOutOfDate
          t={t}
          detail={fallbackError instanceof Error ? fallbackError.message : undefined}
        />
      );
    }
  }

  // Each batch comes back ordered within itself; the merged list still needs sorting.
  const days = batched.sort((a, b) => (a.work_date < b.work_date ? 1 : -1));

  const rule = DEFAULT_PAY_RULE;
  // The same ladder the payroll run reads, so the deduction shown here is the
  // one the payslip will take.
  const { data: lateRules } = await supabase
    .from("late_penalty_rules")
    .select("*")
    .eq("is_active", true)
    .order("from_minutes", { ascending: true })
    .order("id", { ascending: true });
  const tiers = (lateRules ?? []).map(toLateTier);
  const daysInMonth = new Date(Number(from.slice(0, 4)), Number(from.slice(5, 7)), 0).getDate();

  const byProfile = new Map<string, DayRow[]>();
  for (const row of (days ?? []) as DayRow[]) {
    const list = byProfile.get(row.profile_id) ?? [];
    list.push(row);
    byProfile.set(row.profile_id, list);
  }

  const termsOf = (p: {
    monthly_salary: number | null;
    worker_type: string;
    flexible_hours?: boolean | null;
    weekend_hourly_rate?: number | null;
    holiday_hourly_rate?: number | null;
  }): PayTerms => ({
    monthlySalary: Number(p.monthly_salary ?? 0),
    contractor: p.worker_type === "contractor",
    flexible: Boolean(p.flexible_hours),
    weekendRate: p.weekend_hourly_rate == null ? null : Number(p.weekend_hourly_rate),
    holidayRate: p.holiday_hourly_rate == null ? null : Number(p.holiday_hourly_rate),
  });

  /** Turns one person's stored days into the buckets payroll would produce. */
  function summarise(profileId: string, dutyHours: number, terms?: PayTerms): Summary {
    const rows = byProfile.get(profileId) ?? [];
    const asDays: AttendanceDay[] = rows.map((row) => ({
      workDate: row.work_date,
      dayType: (row.day_type ?? "workday") as DayType,
      hoursWorked: Number(row.regular_hours ?? 0),
      status: (row.status ?? "pending") as AttendanceDay["status"],
      minutesLate: row.minutes_late ?? 0,
      // Without this, splitDayHours() below rounds a day payroll already
      // floored a second time, and this screen's "buckets payroll would
      // produce" stop being that.
      hoursAreFinal: row.hours_are_final ?? false,
      doubleDuty: isDoubleDutyNote(row.note),
    }));

    const buckets = asDays.map((d) => splitDayHours(d, rule, dutyHours));
    const workingDays = countWorkingDays(asDays);
    const offHours = buckets.reduce((total, b) => total + b.weekend, 0);
    const holidayHours = buckets.reduce((total, b) => total + b.holiday, 0);
    const allOvertime = buckets.reduce((total, b) => total + b.overtime, 0);

    // A contractor is billed as a firm and a fixed salary is not earned by the
    // day, so neither is priced here — as before.
    const priced = terms !== undefined && !terms.contractor && dutyHours > 0;
    const salary = terms?.monthlySalary ?? 0;
    const perDay = priced ? dailyRate(salary, daysInMonth) : 0;
    const perOt = priced ? overtimeRate(salary, daysInMonth) : 0;
    // Sunday duty hours count double, the rest is overtime — as payroll prices it.
    const sunday = sundayPay(asDays, rule, dutyHours, {}, {
      dutyHourly: dutyHours > 0 ? perDay / dutyHours : 0,
      overtime: perOt,
    });
    const weekdayOvertime = roundMoney(allOvertime - sunday.hours);
    const weekendRate = terms?.weekendRate ?? rule.weekendHourlyRate;
    const holidayRate = terms?.holidayRate ?? rule.holidayHourlyRate;
    const lateAmount =
      priced && !terms.flexible
        ? calculateLatePenalties(asDays, tiers, perDay, salary, dutyHours).total
        : 0;

    return {
      rows,
      asDays,
      buckets,
      workingDays,
      workingPay: roundMoney(
        workingDays * perDay +
          (dutyHours > 0 ? (secondDutyHours(asDays, rule, dutyHours) * perDay) / dutyHours : 0),
      ),
      sundayDays: sunday.days,
      sundayHours: roundMoney(sunday.hours + offHours + holidayHours),
      sundayPay: priced
        ? roundMoney(sunday.amount + offHours * weekendRate + holidayHours * holidayRate)
        : 0,
      overtimePay: roundMoney(weekdayOvertime * perOt),
      lateAmount,
      overtime: weekdayOvertime,
      clocked: rows.reduce((total, r) => total + Number(r.regular_hours ?? 0), 0),
      late: rows.filter((r) => r.is_late).length,
    };
  }

  /*
   * A log whose window reaches today is still filling up, so it refreshes on
   * the same half-minute the terminals are polled on and new punches appear
   * without anyone reloading. A window that ended in the past cannot change,
   * and re-rendering a closed month on a timer is pure load.
   */
  const showsToday = to >= todayInPakistan();

  const daysView = params.view === "days";
  // The filters the toggle must carry across, so switching view keeps the cohort.
  const viewQuery = new URLSearchParams({ from, to });
  if (params.q) viewQuery.set("q", params.q);
  for (const id of selectedDepts) viewQuery.append("dept", id);

  return (
    <div className="space-y-5 pb-6">
      {showsToday ? <AutoRefresh seconds={ATTENDANCE_REFRESH_SECONDS} /> : null}

      <Card className="p-4 sm:p-6">
        <SectionTitle
          icon={ScrollText}
          title={t.logs.title}
          subtitle={canSeeEveryone ? t.logs.subtitleAll : t.logs.subtitleMine}
          action={
            <div className="flex flex-wrap items-center gap-2">
              <AskAbout
                label={`${from} – ${to}`}
                context={{
                  surface: "attendance-log",
                  subject: `${from} to ${to}`,
                  facts: { from, to, people: visible.length, days: days.length },
                }}
              />
              <ExportButtons
                kind="attendance"
                label={t.logs.viewSummary}
                params={{ from, to, dept: selectedDepts.join(",") || undefined }}
              />
              <Link
                href="/attendance"
                className="rounded-xl bg-secondary px-4 py-2.5 text-sm font-semibold text-foreground transition-colors hover:text-primary"
              >
                {t.logs.liveBoard}
              </Link>
            </div>
          }
        />

        {/* A plain GET form: the filters belong in the URL so a log can be
            linked to in a message about a disputed payslip. */}
        <form className="space-y-3">
          {/* Pressing Show keeps the view that was open. */}
          {params.view === "days" ? <input type="hidden" name="view" value="days" /> : null}
          <div className="grid gap-3 sm:grid-cols-[1fr_1fr_9rem_9rem_auto]">
            <label className="block">
              <span className="text-xs font-semibold text-muted-foreground">{t.common.person}</span>
              <select
                name="person"
                defaultValue={personId}
                disabled={!canSeeEveryone}
                className="mt-1 w-full rounded-2xl border border-input bg-background px-4 py-2.5 text-sm outline-none focus:border-primary disabled:opacity-60"
              >
                <option value="">
                  {selectedDepts.length > 0 ? t.logs.everyoneInDepartments : t.logs.everyone}
                </option>
                {visible.map((p) => (
                  /*
                   * `dir` and the class rather than `<Latin>`: an <option> may
                   * only contain text, so the <bdi> element cannot go inside
                   * one. This is the same guarantee spelt out as attributes —
                   * without it a right-to-left page can show `1042-RD` for the
                   * code `RD-1042` in the very list used to pick a person.
                   */
                  <option key={p.id} value={p.id} dir="ltr" className="font-latin">
                    {p.full_name} · {p.employee_code}
                  </option>
                ))}
              </select>
            </label>
            <label className="block sm:col-span-1">
              <span className="text-xs font-semibold text-muted-foreground">{t.common.search}</span>
              <input
                type="search"
                name="q"
                defaultValue={params.q ?? ""}
                placeholder={t.common.searchPlaceholder}
                className="mt-1 w-full rounded-2xl border border-input bg-background px-4 py-2.5 text-sm outline-none focus:border-primary"
              />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-muted-foreground">{t.logs.from}</span>
              <input
                type="date"
                name="from"
                defaultValue={from}
                className="mt-1 w-full rounded-2xl border border-input bg-background px-4 py-2.5 text-sm outline-none focus:border-primary"
              />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-muted-foreground">{t.logs.to}</span>
              <input
                type="date"
                name="to"
                defaultValue={to}
                className="mt-1 w-full rounded-2xl border border-input bg-background px-4 py-2.5 text-sm outline-none focus:border-primary"
              />
            </label>
            <button
              type="submit"
              className="mt-[1.35rem] h-[2.7rem] rounded-2xl bg-charcoal px-5 text-sm font-bold text-charcoal-foreground transition-opacity hover:opacity-90"
            >
              {t.common.show}
            </button>
          </div>

          {canSeeEveryone ? (
            <fieldset>
              <legend className="text-xs font-semibold text-muted-foreground">
                {t.logs.departmentsHint}
              </legend>
              {/* Checkboxes rather than a multi-select: picking four of
                  thirty-four with ctrl-click is a trap on a touch screen. */}
              <div className="mt-2 flex flex-wrap gap-1.5">
                {(departments ?? []).map((d) => {
                  const checked = selectedDepts.includes(d.id);
                  return (
                    /*
                     * The tick state is styled from the checkbox itself with
                     * peer-checked, not from the server-rendered value. Styling it
                     * from `checked` alone left the chip looking identical until the
                     * form was submitted, so ticking a department appeared to do
                     * nothing and the filter read as broken. `defaultChecked` still
                     * seeds the state from the URL on load.
                     */
                    <label key={d.id} className="cursor-pointer">
                      <input
                        type="checkbox"
                        name="dept"
                        value={d.id}
                        defaultChecked={checked}
                        className="peer sr-only"
                      />
                      <span
                        className={cn(
                          "block rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors",
                          "border-border bg-card text-muted-foreground hover:text-foreground",
                          "peer-checked:border-primary peer-checked:bg-primary/10 peer-checked:text-primary",
                          // The checkbox is visually hidden, so without this the
                          // chips cannot be navigated by keyboard.
                          "peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-focus-visible:ring-offset-1",
                        )}
                      >
                        {/* A department name is a Latin string the office
                            typed — `Auto 01`, `Zafar Nug Packing` — so it is
                            isolated like every other stored value on this
                            screen, and like the person names in the
                            `<option>` list above. Left bare it would be set
                            in Nastaliq and left to the paragraph's direction,
                            which is the reordering this wave exists to
                            prevent. */}
                        <Latin>{d.name}</Latin>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          ) : null}
        </form>

        {/* Not offered to someone held to their own record: the export route
            needs attendance.view.all and would refuse it. */}
        {canSeeEveryone ? (
          <LogDownload
            defaultFrom={from}
            defaultTo={to}
            person={person?.id}
            departments={selectedDepts}
            allDepartments={departments ?? []}
          />
        ) : null}
      </Card>

      {!person ? (
        <ViewToggle t={t} current={daysView ? "days" : "summary"} query={viewQuery} />
      ) : null}

      {person ? (
        <PersonLog
          t={t}
          person={person}
          summary={summarise(person.id, Number(person.duty_hours ?? 8), termsOf(person))}
          daysInMonth={daysInMonth}
          from={from}
          to={to}
          departmentName={person.department_id ? deptName.get(person.department_id) : undefined}
          canApprove={canApprove}
          canCorrect={canCorrect}
        />
      ) : daysView ? (
        <DaysView
          t={t}
          people={cohort}
          days={days}
          deptName={deptName}
          from={from}
          to={to}
          canCorrect={canCorrect}
        />
      ) : (
        <Cohort
          t={t}
          people={cohort}
          summarise={(p) => summarise(p.id, Number(p.duty_hours ?? 8), termsOf(p))}
          deptName={deptName}
          daysInMonth={daysInMonth}
          from={from}
          to={to}
          selectedDepts={selectedDepts}
        />
      )}
    </div>
  );
}

/** Summary or day-by-day. Plain links: the choice belongs in the URL. */
function ViewToggle({
  t,
  current,
  query,
}: {
  t: Dictionary;
  current: "summary" | "days";
  query: URLSearchParams;
}) {
  const options = [
    { view: "summary", label: t.logs.viewSummary },
    { view: "days", label: t.logs.viewDays },
  ] as const;

  return (
    <div className="flex flex-wrap gap-2">
      {options.map(({ view, label }) => {
        const next = new URLSearchParams(query);
        if (view === "days") next.set("view", "days");
        return (
          <Link
            key={view}
            href={`/attendance/logs?${next.toString()}`}
            className={cn(
              "rounded-xl px-4 py-2 text-sm font-semibold transition-colors",
              current === view
                ? "bg-charcoal text-charcoal-foreground"
                : "bg-secondary text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </Link>
        );
      })}
    </div>
  );
}

/** The most day rows drawn at once; a month of the whole factory is thousands. */
const DAYS_CAP = 300;

/** Every stored day in scope, each with the control to correct its check-in / out. */
function DaysView({
  t,
  people,
  days,
  deptName,
  from,
  to,
  canCorrect,
}: {
  t: Dictionary;
  people: { id: string; full_name: string; employee_code: string; department_id: string | null }[];
  days: DayRow[];
  deptName: Map<string, string>;
  from: string;
  to: string;
  canCorrect: boolean;
}) {
  const byId = new Map(people.map((p) => [p.id, p]));
  const rows = days
    .filter((d) => byId.has(d.profile_id))
    .sort((a, b) =>
      a.work_date === b.work_date
        ? byId.get(a.profile_id)!.full_name.localeCompare(byId.get(b.profile_id)!.full_name)
        : a.work_date < b.work_date
          ? 1
          : -1,
    );
  const shown = rows.slice(0, DAYS_CAP);

  return (
    <>
      <Card className="p-0">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[44rem] text-sm">
            <thead>
              <tr className="border-b border-border text-start text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-3 font-semibold">{t.common.date}</th>
                <th className="px-4 py-3 font-semibold">{t.common.person}</th>
                <th className="px-4 py-3 font-semibold">{t.common.department}</th>
                <th className="px-4 py-3 font-semibold">{t.common.checkedIn}</th>
                <th className="px-4 py-3 font-semibold">{t.common.checkedOut}</th>
                <th className="px-4 py-3 text-end font-semibold">{t.logs.clocked}</th>
                <th className="px-4 py-3 font-semibold">{t.common.status}</th>
                {canCorrect ? <th className="px-4 py-3" /> : null}
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => {
                const person = byId.get(row.profile_id)!;
                return (
                  <tr key={row.id} className="border-b border-border/60 last:border-0">
                    <td className="px-4 py-3 font-semibold">
                      <Latin>{row.work_date}</Latin>
                      {row.is_manual && row.note === "Manual sheet" ? (
                        <span
                          title={t.logs.manualSheet}
                          aria-label={t.logs.manualSheet}
                          className="ms-2 inline-flex items-center rounded-full bg-secondary px-2 py-0.5 text-muted-foreground"
                        >
                          <NotebookPen className="h-3 w-3" aria-hidden />
                        </span>
                      ) : row.is_manual ? (
                        <span className="ms-2 rounded-full bg-secondary px-2 py-0.5 text-[10px] font-bold uppercase text-muted-foreground">
                          {t.logs.edited}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        href={`/attendance/logs?person=${person.id}&from=${from}&to=${to}`}
                        className="font-semibold text-foreground hover:text-primary"
                      >
                        <Latin>{person.full_name}</Latin>
                      </Link>
                      <span className="ms-2 text-xs text-muted-foreground">
                        <Latin>{person.employee_code}</Latin>
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {person.department_id && deptName.get(person.department_id) ? (
                        <Latin>{deptName.get(person.department_id)}</Latin>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      {row.first_in ? <Latin>{formatTime(row.first_in)}</Latin> : "—"}
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      {row.last_out ? <Latin>{formatTime(row.last_out)}</Latin> : "—"}
                    </td>
                    <td className="px-4 py-3 text-end tabular-nums">
                      <Latin>{formatHours(Number(row.regular_hours ?? 0))}</Latin>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {statusLabel(t, row.status)}
                    </td>
                    {canCorrect ? (
                      <td className="px-4 py-3 text-end">
                        <CorrectDayButton
                          day={{
                            id: row.id,
                            profileId: row.profile_id,
                            workDate: row.work_date,
                            firstIn: clockTime(row.first_in),
                            lastOut: clockTime(row.last_out),
                            status: row.status ?? "present",
                          }}
                        />
                      </td>
                    ) : null}
                  </tr>
                );
              })}

              {rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={canCorrect ? 8 : 7}
                    className="px-4 py-10 text-center text-sm text-muted-foreground"
                  >
                    {t.logs.noDaysBetween}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </Card>

      {rows.length > DAYS_CAP ? (
        <p className="px-1 text-xs text-muted-foreground">
          <Fill template={t.logs.daysCapped} values={{ count: DAYS_CAP }} />
        </p>
      ) : null}
    </>
  );
}

/** A row per person, for a department or the whole factory. */
function Cohort({
  t,
  people,
  summarise,
  deptName,
  daysInMonth,
  from,
  to,
  selectedDepts,
}: {
  t: Dictionary;
  people: {
    id: string;
    full_name: string;
    employee_code: string;
    department_id: string | null;
    duty_hours: number;
    monthly_salary: number;
    worker_type: string;
  }[];
  summarise: (person: CohortPerson) => Summary;
  deptName: Map<string, string>;
  daysInMonth: number;
  from: string;
  to: string;
  selectedDepts: string[];
}) {
  const rows = people.map((p) => {
    const s = summarise(p);
    const contractor = p.worker_type === "contractor";

    return {
      person: p,
      ...s,
      contractor,
      // Working days + Sundays + overtime, less lateness: the parts a payslip
      // is built from, each shown in its own column.
      earned: contractor
        ? Number(p.monthly_salary ?? 0)
        : Math.max(0, s.workingPay + s.sundayPay + s.overtimePay - s.lateAmount),
    };
  });

  const totals = rows.reduce(
    (acc, r) => ({
      workingDays: acc.workingDays + r.workingDays,
      overtime: acc.overtime + r.overtime,
      late: acc.late + r.late,
      earned: acc.earned + r.earned,
      workingPay: acc.workingPay + r.workingPay,
      sundayDays: acc.sundayDays + r.sundayDays,
      sundayHours: acc.sundayHours + r.sundayHours,
      sundayPay: acc.sundayPay + r.sundayPay,
      overtimePay: acc.overtimePay + r.overtimePay,
      lateAmount: acc.lateAmount + r.lateAmount,
    }),
    {
      workingDays: 0,
      overtime: 0,
      late: 0,
      earned: 0,
      workingPay: 0,
      sundayDays: 0,
      sundayHours: 0,
      sundayPay: 0,
      overtimePay: 0,
      lateAmount: 0,
    },
  );

  return (
    <>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Tile
          icon={Users}
          label={t.logs.people}
          value={rows.length}
          hint={
            selectedDepts.length > 0 ? (
              <Fill
                template={
                  selectedDepts.length === 1 ? t.logs.departmentCountOne : t.logs.departmentCount
                }
                values={{ count: selectedDepts.length }}
              />
            ) : (
              t.common.everyDepartment
            )
          }
        />
        <Tile
          icon={CalendarDays}
          label={t.logs.workingDays}
          value={totals.workingDays}
          hint={t.logs.attendedNotSunday}
        />
        <Tile
          icon={Clock}
          label={t.logs.overtimeHours}
          value={formatHours(totals.overtime)}
          hint={t.logs.overtimeCap}
        />
        <Tile
          icon={TriangleAlert}
          label={t.logs.lateArrivals}
          value={totals.late}
          hint={t.logs.pastGrace}
        />
      </div>

      <Card className="p-0">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[78rem] text-sm">
            <thead>
              {/* Column alignment is reading flow: the figures sit at the end
                  of the line, which is the right in English and the left in
                  Urdu, so every one of these is logical rather than physical. */}
              <tr className="border-b border-border text-start text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-3 font-semibold">{t.common.person}</th>
                <th className="px-4 py-3 font-semibold">{t.common.department}</th>
                <th className="px-4 py-3 text-end font-semibold">{t.logs.workingDays}</th>
                <th className="px-4 py-3 text-end font-semibold">{t.logs.workingPay}</th>
                <th className="px-4 py-3 text-end font-semibold">{t.common.hours}</th>
                <th className="px-4 py-3 text-end font-semibold">{t.logs.sundays}</th>
                <th className="px-4 py-3 text-end font-semibold">{t.logs.sundayPay}</th>
                <th className="px-4 py-3 text-end font-semibold">{t.logs.overtime}</th>
                <th className="px-4 py-3 text-end font-semibold">{t.logs.overtimePay}</th>
                <th className="px-4 py-3 text-end font-semibold">{t.logs.lateDays}</th>
                <th className="px-4 py-3 text-end font-semibold">{t.logs.lateDeduction}</th>
                <th className="px-4 py-3 text-end font-semibold">{t.logs.netEarned}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.person.id} className="border-b border-border/60 last:border-0">
                  <td className="px-4 py-3">
                    <Link
                      href={`/attendance/logs?person=${row.person.id}&from=${from}&to=${to}`}
                      className="font-semibold text-foreground hover:text-primary"
                    >
                      <Latin>{row.person.full_name}</Latin>
                    </Link>
                    <span className="ms-2 text-xs text-muted-foreground">
                      <Latin>{row.person.employee_code}</Latin>
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">
                    {/* The department name is data the office typed, so it
                        renders as stored — but isolated, like the chips in
                        the filter above and every other stored value here. */}
                    {row.person.department_id && deptName.get(row.person.department_id) ? (
                      <Latin>{deptName.get(row.person.department_id)}</Latin>
                    ) : (
                      "—"
                    )}
                    {row.contractor ? (
                      <span className="ms-2 rounded-full bg-warning-soft px-2 py-0.5 text-[10px] font-bold uppercase text-warning">
                        {t.logs.contract}
                      </span>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 text-end tabular-nums">
                    <Latin>{row.workingDays}</Latin>
                  </td>
                  <td className="px-4 py-3 text-end tabular-nums">
                    <Latin>{amount(row.workingPay)}</Latin>
                  </td>
                  <td className="px-4 py-3 text-end tabular-nums">
                    <Latin>{formatHours(row.clocked)}</Latin>
                  </td>
                  <td
                    className={cn(
                      "px-4 py-3 text-end tabular-nums",
                      row.sundayHours > 0 && "font-semibold text-success",
                    )}
                  >
                    {row.sundayHours > 0 ? (
                      <Latin>{`${row.sundayDays} d · ${formatHours(row.sundayHours)}`}</Latin>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-4 py-3 text-end tabular-nums">
                    <Latin>{amount(row.sundayPay)}</Latin>
                  </td>
                  <td
                    className={cn(
                      "px-4 py-3 text-end tabular-nums",
                      row.overtime > 0 && "font-semibold text-success",
                    )}
                  >
                    {row.overtime > 0 ? <Latin>{formatHours(row.overtime)}</Latin> : "—"}
                  </td>
                  <td className="px-4 py-3 text-end tabular-nums">
                    <Latin>{amount(row.overtimePay)}</Latin>
                  </td>
                  <td
                    className={cn(
                      "px-4 py-3 text-end tabular-nums",
                      row.late > 0 && "font-semibold text-warning",
                    )}
                  >
                    {row.late > 0 ? <Latin>{row.late}</Latin> : "—"}
                  </td>
                  <td
                    className={cn(
                      "px-4 py-3 text-end tabular-nums",
                      row.lateAmount > 0 && "font-semibold text-warning",
                    )}
                  >
                    <Latin>{row.lateAmount > 0 ? `− Rs ${money(row.lateAmount)}` : "—"}</Latin>
                  </td>
                  <td className="px-4 py-3 text-end font-semibold tabular-nums">
                    <Latin>Rs {money(row.earned)}</Latin>
                  </td>
                </tr>
              ))}

              {rows.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-4 py-10 text-center text-sm text-muted-foreground">
                    {t.common.nobodyMatches}
                  </td>
                </tr>
              ) : null}
            </tbody>
            {rows.length > 0 ? (
              <tfoot>
                <tr className="border-t border-border bg-secondary/60 font-bold">
                  <td className="px-4 py-3" colSpan={2}>
                    <Fill
                      template={rows.length === 1 ? t.logs.peopleCountOne : t.logs.peopleCount}
                      values={{ count: rows.length }}
                    />
                  </td>
                  <td className="px-4 py-3 text-end tabular-nums">
                    <Latin>{totals.workingDays}</Latin>
                  </td>
                  <td className="px-4 py-3 text-end tabular-nums">
                    <Latin>{amount(totals.workingPay)}</Latin>
                  </td>
                  <td className="px-4 py-3" />
                  <td className="px-4 py-3 text-end tabular-nums">
                    {totals.sundayHours > 0 ? (
                      <Latin>{`${totals.sundayDays} d · ${formatHours(totals.sundayHours)}`}</Latin>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-4 py-3 text-end tabular-nums">
                    <Latin>{amount(totals.sundayPay)}</Latin>
                  </td>
                  <td className="px-4 py-3 text-end tabular-nums">
                    <Latin>{formatHours(totals.overtime)}</Latin>
                  </td>
                  <td className="px-4 py-3 text-end tabular-nums">
                    <Latin>{amount(totals.overtimePay)}</Latin>
                  </td>
                  <td className="px-4 py-3 text-end tabular-nums">
                    {totals.late > 0 ? <Latin>{totals.late}</Latin> : "—"}
                  </td>
                  <td className="px-4 py-3 text-end tabular-nums">
                    <Latin>
                      {totals.lateAmount > 0 ? `− Rs ${money(totals.lateAmount)}` : "—"}
                    </Latin>
                  </td>
                  <td className="px-4 py-3 text-end tabular-nums">
                    <Latin>Rs {money(totals.earned)}</Latin>
                  </td>
                </tr>
              </tfoot>
            ) : null}
          </table>
        </div>
      </Card>

      <p className="px-1 text-xs text-muted-foreground">{t.logs.earnedNote}</p>
    </>
  );
}

/** One person, day by day. */
function PersonLog({
  t,
  person,
  summary,
  daysInMonth,
  from,
  to,
  departmentName,
  canApprove,
  canCorrect,
}: {
  t: Dictionary;
  person: {
    id: string;
    full_name: string;
    employee_code: string;
    duty_hours: number;
    monthly_salary: number;
    worker_type: string;
    requires_attendance: boolean;
    flexible_hours: boolean;
  };
  summary: Summary;
  daysInMonth: number;
  from: string;
  to: string;
  departmentName: string | undefined;
  canApprove: boolean;
  /** Whether a per-day correction control is offered. */
  canCorrect: boolean;
}) {
  const dutyHours = Number(person.duty_hours ?? 8);
  const contractor = person.worker_type === "contractor";
  const perDay = dailyRate(Number(person.monthly_salary ?? 0), daysInMonth);
  const perOtHour = overtimeRate(Number(person.monthly_salary ?? 0), daysInMonth);

  return (
    <>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Tile
          icon={CalendarDays}
          label={t.logs.workingDays}
          value={summary.workingDays}
          hint={t.logs.attendedNotSunday}
        />
        <Tile
          icon={Clock}
          label={t.logs.hoursClocked}
          value={formatHours(summary.clocked)}
          hint={t.logs.acrossEveryDay}
        />
        <Tile
          icon={Clock}
          label={t.logs.overtimeHours}
          value={formatHours(summary.overtime)}
          hint={<Fill template={t.logs.overtimeBeyond} values={{ hours: `${dutyHours}h` }} />}
        />
        <Tile
          icon={CalendarDays}
          label={t.logs.sundays}
          value={`${summary.sundayDays} d · ${formatHours(summary.sundayHours)}`}
          hint={amount(summary.sundayPay)}
        />
        <Tile
          icon={TriangleAlert}
          label={t.logs.lateArrivals}
          value={summary.late}
          hint={
            summary.lateAmount > 0
              ? `− Rs ${money(summary.lateAmount)}`
              : person.flexible_hours
                ? t.logs.notTrackedFlexible
                : t.logs.pastGrace
          }
        />
      </div>

      <Card className="p-4 sm:p-5">
        <p className="text-sm font-bold text-foreground">
          <Latin>{person.full_name}</Latin>{" "}
          <span className="font-normal text-muted-foreground">
            · <Latin>{person.employee_code}</Latin>
            {/* The department name is data the office typed, so — like in
                the cohort table — it renders as stored, untranslated, and
                isolated so the paragraph cannot reorder it. */}
            {departmentName ? (
              <>
                {" · "}
                <Latin>{departmentName}</Latin>
              </>
            ) : null}
          </span>
        </p>

        {contractor ? (
          <p className="mt-2 text-sm text-warning">{t.logs.contractorNote}</p>
        ) : !person.requires_attendance ? (
          <p className="mt-2 text-sm text-muted-foreground">{t.logs.notPaidFromAttendance}</p>
        ) : perDay > 0 ? (
          <>
            <p className="mt-2 text-sm text-muted-foreground">
              <Fill
                template={t.logs.rateSentence}
                values={{
                  perDay: <strong className="text-foreground">Rs {money(perDay)}</strong>,
                  perHour: <strong className="text-foreground">Rs {money(perOtHour)}</strong>,
                  total: (
                    <strong className="text-foreground">
                      Rs{" "}
                      {money(
                        Math.max(
                          0,
                          summary.workingPay +
                            summary.sundayPay +
                            summary.overtimePay -
                            summary.lateAmount,
                        ),
                      )}
                    </strong>
                  ),
                }}
              />
            </p>
            {/* The arithmetic behind the sentence above — every character in
                it is a figure or a mathematical symbol, so the whole line is
                one Latin run rather than four separate wraps. */}
            <p className="mt-1 text-xs text-muted-foreground">
              <Latin>
                {summary.workingDays} × {money(perDay)} = {money(summary.workingPay)}
                {summary.sundayHours > 0
                  ? ` + Sundays/off-days ${formatHours(summary.sundayHours)} h = ${money(summary.sundayPay)}`
                  : ""}
                {summary.overtime > 0
                  ? ` + overtime ${formatHours(summary.overtime)} × ${money(perOtHour)} = ${money(summary.overtimePay)}`
                  : ""}
                {summary.lateAmount > 0
                  ? ` − late ${summary.late} d = ${money(summary.lateAmount)}`
                  : ""}
                .
              </Latin>
            </p>
          </>
        ) : null}

        {person.flexible_hours ? (
          <p className="mt-2 text-xs text-muted-foreground">{t.logs.flexibleNote}</p>
        ) : null}

        {/* The payslip is the document this screen exists to justify, so it is
            downloadable from beside the days that produced it. */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <ExportButtons
            kind="payslip"
            params={{ person: person.id, from, to }}
            label={t.logs.payslip}
            formats={["pdf"]}
          />

          {canApprove ? (
            <ApproveRange
              profileId={person.id}
              from={from}
              to={to}
              approvedCount={summary.rows.filter((r) => r.approved_at).length}
              totalCount={summary.rows.length}
            />
          ) : null}
        </div>

        <Link
          href={`/attendance/logs?from=${from}&to=${to}`}
          className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
        >
          {/* "Back" is a direction, so the arrow turns round with the page. */}
          <ArrowLeft className="size-3 rtl-flip" />
          {t.logs.backToEveryone}
        </Link>
      </Card>

      <Card className="p-0">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[48rem] text-sm">
            <thead>
              {/* Column alignment is reading flow, as in the cohort table
                  above: figures sit at the end of the line, logical rather
                  than physical. */}
              <tr className="border-b border-border text-start text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-3 font-semibold">{t.common.date}</th>
                <th className="px-4 py-3 font-semibold">{t.common.checkedIn}</th>
                <th className="px-4 py-3 font-semibold">{t.common.checkedOut}</th>
                <th className="px-4 py-3 text-end font-semibold">{t.logs.clocked}</th>
                <th className="px-4 py-3 text-end font-semibold">{t.logs.duty}</th>
                <th className="px-4 py-3 text-end font-semibold">{t.logs.sundays}</th>
                <th className="px-4 py-3 text-end font-semibold">{t.logs.overtime}</th>
                <th className="px-4 py-3 text-end font-semibold">{t.common.late}</th>
                <th className="px-4 py-3 font-semibold">{t.logs.counts}</th>
                {canCorrect ? <th className="px-4 py-3" /> : null}
              </tr>
            </thead>
            <tbody>
              {summary.rows.map((row, index) => {
                const buckets = summary.buckets[index]!;
                const sunday = isSunday(row.work_date);
                const attended = row.status === "present" || row.status === "partial";
                const clocked = Number(row.regular_hours ?? 0);
                // Anything past duty + the ceiling is recorded but never paid.
                const unpaid = Math.max(
                  0,
                  clocked - buckets.regular - buckets.overtime - buckets.weekend - buckets.holiday,
                );
                // A default Sunday's hours are overtime by rule; off-days and
                // holidays run at their own rates. All three are "not a working
                // day", so they sit in one column apart from weekday overtime.
                const offDayHours = sunday
                  ? buckets.overtime + buckets.weekend + buckets.holiday
                  : buckets.weekend + buckets.holiday;
                const weekdayOvertime = sunday ? 0 : buckets.overtime;

                return (
                  <tr
                    key={row.work_date}
                    className={cn(
                      "border-b border-border/60 last:border-0",
                      sunday && "bg-secondary/60",
                    )}
                  >
                    <td className="px-4 py-3">
                      <span className="font-semibold text-foreground">
                        <Latin>{row.work_date}</Latin>
                      </span>
                      {sunday ? (
                        <span className="ms-2 rounded-full bg-warning-soft px-2 py-0.5 text-[10px] font-bold uppercase text-warning">
                          {t.logs.sunday}
                        </span>
                      ) : null}
                      {row.is_manual && row.note === "Manual sheet" ? (
                        <span
                          title={t.logs.manualSheet}
                          aria-label={t.logs.manualSheet}
                          className="ms-2 inline-flex items-center rounded-full bg-secondary px-2 py-0.5 text-muted-foreground"
                        >
                          <NotebookPen className="h-3 w-3" aria-hidden />
                        </span>
                      ) : row.is_manual ? (
                        <span className="ms-2 rounded-full bg-secondary px-2 py-0.5 text-[10px] font-bold uppercase text-muted-foreground">
                          {t.logs.edited}
                        </span>
                      ) : null}
                      {row.approved_at ? (
                        <span className="ms-2 rounded-full bg-success-soft px-2 py-0.5 text-[10px] font-bold uppercase text-success">
                          {t.logs.approved}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      {row.first_in ? <Latin>{formatTime(row.first_in)}</Latin> : "—"}
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      {row.last_out ? <Latin>{formatTime(row.last_out)}</Latin> : "—"}
                    </td>
                    <td className="px-4 py-3 text-end tabular-nums">
                      <Latin>{formatHours(clocked)}</Latin>
                      {unpaid > 0 ? (
                        <span
                          className="ms-1.5 text-[10px] font-bold uppercase text-muted-foreground"
                          title={t.logs.unpaidHint}
                        >
                          {/* The plus belongs to the figure, not to the
                              sentence. A plus sign is bidi-neutral, so left
                              outside the isolated run its position is decided
                              by the paragraph, and `+2.00` typesets as
                              `2.00 +` in Urdu — the same mechanism that turns
                              `RD-1042` into `1042-RD`. Passed as part of the
                              slot value, it goes through `<Latin>` with its
                              number, as one unit. */}
                          <Fill
                            template={t.logs.unpaidHours}
                            values={{ hours: `+${formatHours(unpaid)}` }}
                          />
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-end tabular-nums">
                      <Latin>{formatHours(buckets.regular)}</Latin>
                    </td>
                    <td
                      className={cn(
                        "px-4 py-3 text-end tabular-nums",
                        offDayHours > 0 && "font-semibold text-success",
                      )}
                    >
                      {offDayHours > 0 ? <Latin>{formatHours(offDayHours)}</Latin> : "—"}
                    </td>
                    <td
                      className={cn(
                        "px-4 py-3 text-end tabular-nums",
                        weekdayOvertime > 0 && "font-semibold text-success",
                      )}
                    >
                      {weekdayOvertime > 0 ? <Latin>{formatHours(weekdayOvertime)}</Latin> : "—"}
                    </td>
                    <td
                      className={cn(
                        "px-4 py-3 text-end tabular-nums",
                        row.is_late && "font-semibold text-warning",
                      )}
                    >
                      {row.minutes_late ? <Latin>{row.minutes_late}m</Latin> : "—"}
                    </td>
                    <td className="px-4 py-3">
                      {attended && !sunday ? (
                        <span className="rounded-full bg-success-soft px-2.5 py-1 text-[10px] font-bold uppercase text-success">
                          <Fill template={t.logs.countsDay} values={{ count: 1 }} />
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          {sunday ? t.logs.overtimeOnly : statusLabel(t, row.status)}
                        </span>
                      )}
                    </td>
                    {canCorrect ? (
                      <td className="px-4 py-3 text-end">
                        <CorrectDayButton
                          day={{
                            id: row.id,
                            profileId: row.profile_id,
                            workDate: row.work_date,
                            // The dialog's time inputs want HH:MM on the
                            // factory's clock; the column stores an instant.
                            firstIn: clockTime(row.first_in),
                            lastOut: clockTime(row.last_out),
                            status: row.status ?? "present",
                          }}
                        />
                      </td>
                    ) : null}
                  </tr>
                );
              })}

              {summary.rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={canCorrect ? 10 : 9}
                    className="px-4 py-10 text-center text-sm text-muted-foreground"
                  >
                    <Fill template={t.logs.noAttendanceBetween} values={{ from, to }} />
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

function Tile({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: typeof Clock;
  label: string;
  value: ReactNode;
  hint: ReactNode;
}) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 text-muted-foreground">
        <Icon className="size-4" />
        <span className="text-xs font-semibold uppercase tracking-wide">{label}</span>
      </div>
      {/* `value` is always a figure — a count, a total, a formatted hour
          figure — so it is wrapped here, once, rather than at each of the
          eight call sites. */}
      <p className="mt-2 text-2xl font-bold tabular-nums text-foreground">
        <Latin>{value}</Latin>
      </p>
      <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>
    </Card>
  );
}
