import type { Metadata } from "next";
import Link from "next/link";
import { Layers } from "lucide-react";

import { Card, SectionTitle } from "@/components/ui-kit";
import { Latin } from "@/components/latin";
import { requireAnyPermission } from "@/lib/auth/session";
import { dictionaryFor } from "@/lib/i18n";
import {
  canteenCardDepartmentIds,
  withoutCanteenCards,
  withoutCardDepartments,
} from "@/lib/people/canteen-cards";
import { matchesPerson } from "@/lib/people/match";
import { attendancePay } from "@/lib/payroll/attendance-pay";
import { employedDaysInMonth } from "@/lib/payroll/employment";
import { isDoubleDutyNote, isSunday, roundMoney } from "@/lib/payroll/hours";
import { toEmployee, toLateTier } from "@/lib/payroll/mappers";
import { sundayHoursText, sundayPayText } from "@/lib/payroll/sunday-text";
import {
  DEFAULT_PAY_RULE,
  type AttendanceDay,
  type AttendanceStatus,
  type DayType,
  type PayslipLine,
} from "@/lib/payroll/types";
import { selectAllInBatches } from "@/lib/supabase/in-batches";
import { createClient } from "@/lib/supabase/server";
import { clockTime, todayInPakistan } from "@/lib/time";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: { absolute: "Depth Attendance Logs | Rado Dyeing and Textile" },
  description:
    "Every day of every person: check-in, check-out, hours, overtime, pay and deductions.",
};

export const dynamic = "force-dynamic";

/**
 * The Attendance Log, opened up one day at a time.
 *
 * The log's summary answers "what did the month come to". This answers the
 * question after it — "which day made that figure" — with one row per calendar
 * date for each person: in, out, hours, the duty and overtime they split into,
 * what that day paid and what lateness took off it. Then the person's totals,
 * and, when the range is exactly a pay period that has been run, the run's own
 * deductions (advances, loans, suit) and net.
 *
 * Priced by the payroll engine itself (`attendancePay`), one date at a time
 * for the rows and the whole range at once for the totals, so the totals are
 * the pay run's own figures.
 */

/** A page of a whole factory's month is thirteen thousand rows; nobody reads that. */
const MAX_PEOPLE = 60;

const money = (value: number) =>
  value.toLocaleString("en-PK", { maximumFractionDigits: 0, minimumFractionDigits: 0 });
const rs = (value: number) => (value > 0 ? `Rs ${money(value)}` : "—");
const hrs = (value: number) => (value > 0 ? value.toFixed(2) : "—");

interface DayRow {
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
  hours_are_final: boolean;
  note: string | null;
}

interface Person {
  id: string;
  full_name: string;
  employee_code: string;
  department_id: string | null;
  duty_hours: number;
  monthly_salary: number;
  worker_type: string;
  flexible_hours: boolean | null;
  weekend_hourly_rate: number | null;
  holiday_hourly_rate: number | null;
  requires_attendance: boolean;
  salary_from: string | null;
  left_on: string | null;
}

/** One priced calendar date for one person. */
interface PricedDay {
  date: string;
  row: DayRow | null;
  sunday: boolean;
  hours: number;
  duty: number;
  overtime: number;
  /** Sunday, off-day and holiday hours: paid apart from weekday overtime. */
  offHours: number;
  lateMinutes: number;
  dayPay: number;
  overtimePay: number;
  offPay: number;
  lateDeduction: number;
  total: number;
  /** Sunday work written as normal x 2; empty when there is none. */
  offHoursText: string;
  offPayText: string;
}

function datesBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = new Date(`${from}T00:00:00Z`); ; d.setUTCDate(d.getUTCDate() + 1)) {
    const iso = d.toISOString().slice(0, 10);
    if (iso > to || out.length > 62) break;
    out.push(iso);
  }
  return out;
}

const WEEKDAY = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" });
const DATE = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" });

export default async function DepthAttendanceLogPage({
  searchParams,
}: {
  searchParams: Promise<{
    from?: string;
    to?: string;
    person?: string;
    dept?: string | string[];
    q?: string;
  }>;
}) {
  const session = await requireAnyPermission(["attendance.view", "attendance.view.all"]);
  const t = dictionaryFor(session.profile.language);
  const params = await searchParams;
  const supabase = await createClient();

  const today = todayInPakistan();
  const from = params.from || `${today.slice(0, 7)}-01`;
  const to = params.to && params.to >= from ? params.to : today < from ? from : today;
  const dates = datesBetween(from, to);

  const canSeeEveryone = session.isSuperuser || session.permissions.has("attendance.view.all");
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
        "id, full_name, employee_code, department_id, duty_hours, monthly_salary, worker_type, flexible_hours, weekend_hourly_rate, holiday_hourly_rate, requires_attendance, pay_class, hourly_rate, ot_hourly_rate, sunday_policy, overtime_eligible, payroll_exempt, salary_from, left_on",
      )
      .eq("status", "active")
      .order("full_name")
      .overrideTypes<Person[]>(),
    canteenCardDepartmentIds(supabase),
  ]);
  const departments = withoutCardDepartments(allDepartments ?? [], cardDepartments);
  const staff = withoutCanteenCards(allStaff ?? [], cardDepartments);
  const deptName = new Map(departments.map((d) => [d.id, d.name]));

  const visible = canSeeEveryone ? staff : staff.filter((p) => p.id === session.userId);
  const personId = params.person || (canSeeEveryone ? "" : session.userId);
  const chosen = personId ? visible.filter((p) => p.id === personId) : null;
  const scoped = chosen
    ? chosen
    : visible
        .filter(
          (p) =>
            selectedDepts.length === 0 ||
            (p.department_id && selectedDepts.includes(p.department_id)),
        )
        .filter((p) => matchesPerson(p, params.q ?? ""));
  // Nothing narrows the cohort yet: ask, rather than render the whole factory.
  const narrowed = Boolean(chosen) || selectedDepts.length > 0 || Boolean(params.q?.trim());
  const tooMany = scoped.length > MAX_PEOPLE;
  const cohort = narrowed && !tooMany ? scoped : [];
  const ids = cohort.map((p) => p.id);

  const days = await selectAllInBatches<DayRow>(
    ids,
    (batch, first, last) =>
      supabase
        .from("attendance_days")
        .select(
          "profile_id, work_date, first_in, last_out, regular_hours, day_type, status, minutes_late, is_late, is_manual, hours_are_final, note",
        )
        .in("profile_id", batch)
        .gte("work_date", from)
        .lte("work_date", to)
        .order("profile_id")
        .order("work_date")
        .range(first, last)
        .overrideTypes<DayRow[]>(),
    `Could not read attendance for ${from} to ${to}`,
  );
  const dayOf = new Map(days.map((d) => [`${d.profile_id}|${d.work_date}`, d]));

  // The late ladder payroll reads, so a day's deduction here is the payslip's.
  const { data: lateRules } = await supabase
    .from("late_penalty_rules")
    .select("*")
    .eq("is_active", true)
    .order("from_minutes", { ascending: true })
    .order("id", { ascending: true });
  const tiers = (lateRules ?? []).map(toLateTier);
  const daysInMonth = new Date(Number(from.slice(0, 4)), Number(from.slice(5, 7)), 0).getDate();
  const rule = DEFAULT_PAY_RULE;

  /*
   * The run's own deductions — advances, loans, suit — exist only on a pay run,
   * and only make sense against the period it covers. So they are shown when
   * the range is exactly a period that has been run, and not guessed otherwise.
   */
  const { data: periods } = await supabase
    .from("payroll_periods")
    .select("id, label, status")
    .eq("period_start", from)
    .eq("period_end", to);
  const period = periods?.[0] ?? null;
  const items = period
    ? await selectAllInBatches<{
        profile_id: string;
        gross: number;
        deductions: number;
        tax: number;
        net: number;
        breakdown: unknown;
      }>(
        ids,
        (batch, first, last) =>
          supabase
            .from("payroll_items")
            .select("profile_id, gross, deductions, tax, net, breakdown")
            .eq("period_id", period.id)
            .in("profile_id", batch)
            .range(first, last),
        "Could not read the pay run",
      )
    : [];
  const itemOf = new Map(items.map((i) => [i.profile_id, i]));

  const toDay = (row: DayRow): AttendanceDay => ({
    workDate: row.work_date,
    dayType: (row.day_type ?? "workday") as DayType,
    hoursWorked: Number(row.regular_hours ?? 0),
    status: (row.status ?? "pending") as AttendanceDay["status"],
    minutesLate: row.minutes_late ?? 0,
    hoursAreFinal: row.hours_are_final ?? false,
    doubleDuty: isDoubleDutyNote(row.note),
  });

  const payOf = (person: Person, attendance: AttendanceDay[]) =>
    attendancePay({
      employee: toEmployee(person as unknown as Record<string, unknown>),
      days: attendance,
      rule,
      tiers,
      daysInMonth,
      employedDays: employedDaysInMonth(
        `${from.slice(0, 7)}-01`,
        daysInMonth,
        person.salary_from,
        person.left_on,
      ),
    });

  function price(person: Person): PricedDay[] {
    return dates.map((date) => {
      const row = dayOf.get(`${person.id}|${date}`) ?? null;
      const sunday = isSunday(date);
      if (!row) {
        return {
          date,
          row,
          sunday,
          hours: 0,
          duty: 0,
          overtime: 0,
          offHours: 0,
          lateMinutes: 0,
          dayPay: 0,
          overtimePay: 0,
          offPay: 0,
          lateDeduction: 0,
          total: 0,
          offHoursText: "",
          offPayText: "",
        };
      }
      const pay = payOf(person, [toDay(row)]);
      const dayPay = pay.fixed ? 0 : pay.dayPay;
      return {
        date,
        row,
        sunday,
        hours: Number(row.regular_hours ?? 0),
        duty: pay.dutyHours,
        overtime: pay.overtimeHours,
        offHours: pay.offHours,
        lateMinutes: person.flexible_hours ? 0 : row.is_late ? (row.minutes_late ?? 0) : 0,
        dayPay,
        overtimePay: pay.overtimePay,
        offPay: pay.offPay,
        offHoursText: sundayHoursText(pay.sunday.dutyHours, pay.sunday.overtimeHours),
        offPayText: sundayPayText(pay.sunday.normalAmount, pay.sunday.overtimeAmount),
        lateDeduction: pay.lateDeduction,
        total: roundMoney(dayPay + pay.overtimePay + pay.offPay - pay.lateDeduction),
      };
    });
  }

  const people = cohort.map((person) => {
    const priced = price(person);
    const whole = payOf(
      person,
      dates.flatMap((date) => {
        const row = dayOf.get(`${person.id}|${date}`);
        return row ? [toDay(row)] : [];
      }),
    );
    const sum = (pick: (d: PricedDay) => number) =>
      roundMoney(priced.reduce((t, d) => t + pick(d), 0));
    return {
      person,
      priced,
      totals: {
        days: whole.paidDays,
        hours: sum((d) => d.hours),
        duty: whole.dutyHours,
        overtime: whole.overtimeHours,
        offHours: whole.offHours,
        lateMinutes: sum((d) => d.lateMinutes),
        dayPay: whole.dayPay,
        overtimePay: whole.overtimePay,
        offPay: whole.offPay,
        lateDeduction: whole.lateDeduction,
        total: whole.total,
      },
      sundayText: {
        hours: sundayHoursText(whole.sunday.dutyHours, whole.sunday.overtimeHours),
        pay: sundayPayText(whole.sunday.normalAmount, whole.sunday.overtimeAmount),
      },
      item: itemOf.get(person.id) ?? null,
    };
  });
  const grand = people.reduce(
    (g, p) => ({
      hours: g.hours + p.totals.hours,
      overtime: g.overtime + p.totals.overtime + p.totals.offHours,
      earned: g.earned + p.totals.dayPay + p.totals.overtimePay + p.totals.offPay,
      late: g.late + p.totals.lateDeduction,
      total: g.total + p.totals.total,
    }),
    { hours: 0, overtime: 0, earned: 0, late: 0, total: 0 },
  );

  const input =
    "mt-1 w-full rounded-2xl border border-input bg-background px-4 py-2.5 text-sm outline-none focus:border-primary";

  return (
    <div className="space-y-5 pb-6">
      <Card className="p-4 sm:p-6">
        <SectionTitle
          icon={Layers}
          title="Depth Attendance Logs"
          subtitle="Every day of every person — check-in, check-out, hours, duty, overtime, what the day paid and what lateness took off — with totals"
          action={
            <Link
              href={`/attendance/logs?from=${from}&to=${to}`}
              className="rounded-xl bg-secondary px-4 py-2.5 text-sm font-semibold text-foreground transition-colors hover:text-primary"
            >
              {t.nav.attendanceLog}
            </Link>
          }
        />
        <form className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-[1fr_1fr_9rem_9rem_auto]">
            <label className="block">
              <span className="text-xs font-semibold text-muted-foreground">{t.common.person}</span>
              <select
                name="person"
                defaultValue={personId}
                disabled={!canSeeEveryone}
                className={cn(input, "disabled:opacity-60")}
              >
                <option value="">
                  {selectedDepts.length > 0 ? t.logs.everyoneInDepartments : t.logs.everyone}
                </option>
                {visible.map((p) => (
                  <option key={p.id} value={p.id} dir="ltr" className="font-latin">
                    {p.full_name} · {p.employee_code}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-muted-foreground">{t.common.search}</span>
              <input
                type="search"
                name="q"
                defaultValue={params.q ?? ""}
                placeholder={t.common.searchPlaceholder}
                className={input}
              />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-muted-foreground">{t.logs.from}</span>
              <input type="date" name="from" defaultValue={from} className={input} />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-muted-foreground">{t.logs.to}</span>
              <input type="date" name="to" defaultValue={to} className={input} />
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
              <div className="mt-2 flex flex-wrap gap-1.5">
                {departments.map((d) => (
                  <label key={d.id} className="cursor-pointer">
                    <input
                      type="checkbox"
                      name="dept"
                      value={d.id}
                      defaultChecked={selectedDepts.includes(d.id)}
                      className="peer sr-only"
                    />
                    <span
                      className={cn(
                        "block rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors",
                        "border-border bg-card text-muted-foreground hover:text-foreground",
                        "peer-checked:border-primary peer-checked:bg-primary/10 peer-checked:text-primary",
                        "peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-focus-visible:ring-offset-1",
                      )}
                    >
                      <Latin>{d.name}</Latin>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}
        </form>
      </Card>

      {!narrowed ? (
        <Card className="p-6 text-sm text-muted-foreground">
          Pick a person, tick one or more departments, or search, then press {t.common.show}.
        </Card>
      ) : tooMany ? (
        <Card className="p-6 text-sm text-muted-foreground">
          That is {scoped.length} people. Narrow it to {MAX_PEOPLE} or fewer — one department at a
          time works well.
        </Card>
      ) : people.length === 0 ? (
        <Card className="p-6 text-sm text-muted-foreground">Nobody matches.</Card>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-5">
            <Tile label="People" value={String(people.length)} />
            <Tile label="Hours" value={`${grand.hours.toFixed(2)} h`} />
            <Tile label="Overtime + Sunday" value={`${grand.overtime.toFixed(2)} h`} />
            <Tile label="Late deductions" value={rs(roundMoney(grand.late))} />
            <Tile label="Earned after lateness" value={rs(roundMoney(grand.total))} strong />
          </div>
          {people.map(({ person, priced, totals, sundayText, item }) => (
            <PersonCard
              key={person.id}
              person={person}
              department={person.department_id ? (deptName.get(person.department_id) ?? "") : ""}
              priced={priced}
              totals={totals}
              sundayText={sundayText}
              item={item}
              periodLabel={period?.label ?? null}
              statusLabels={t.status.attendance}
            />
          ))}
          <p className="text-xs text-muted-foreground">
            Day pay is the daily rate (monthly salary ÷ {daysInMonth} days) for each day attended,
            Sundays and holidays excepted; with no fixed hours a short day is paid in proportion to
            the duty, and a fixed salary appears only in the total. Overtime is the daily rate ÷ 8
            per hour, capped at four hours a working day. On a Sunday or holiday the duty hours
            count double (a full duty is two days) and the hours past duty are overtime, uncapped.
            Late deduction follows the active late ladder.{" "}
            {period
              ? ""
              : "Advances, loans and net pay show when the dates are exactly a pay period that has been run."}
          </p>
        </>
      )}
    </div>
  );
}

function Tile({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <Card className="p-4">
      <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </div>
      <div className={cn("mt-1 text-xl font-bold", strong && "text-primary")}>{value}</div>
    </Card>
  );
}

function PersonCard({
  person,
  department,
  priced,
  totals,
  sundayText,
  item,
  periodLabel,
  statusLabels,
}: {
  person: Person;
  department: string;
  priced: PricedDay[];
  totals: Record<
    | "days"
    | "hours"
    | "duty"
    | "overtime"
    | "offHours"
    | "lateMinutes"
    | "dayPay"
    | "overtimePay"
    | "offPay"
    | "lateDeduction"
    | "total",
    number
  >;
  sundayText: { hours: string; pay: string };
  item: { gross: number; deductions: number; tax: number; net: number; breakdown: unknown } | null;
  periodLabel: string | null;
  statusLabels: Record<AttendanceStatus, string>;
}) {
  // Allowances and the like: pay that no date earns, so no row above shows it.
  const extras = item
    ? ((item.breakdown ?? []) as PayslipLine[]).filter(
        (l) => l.kind === "earning" && !["OT", "SUNDAY", "WEEKEND", "HOLIDAY"].includes(l.code),
      )
    : [];
  const expected =
    totals.dayPay +
    totals.overtimePay +
    totals.offPay +
    extras.reduce((sum, l) => sum + Number(l.amount), 0);
  // Contract people have no payslip, so an item here always has a price.
  const stale = item !== null && Math.abs(expected - Number(item.gross)) > 1;
  const head = "px-2 py-2 text-right font-semibold whitespace-nowrap";
  const cell = "px-2 py-1.5 text-right tabular-nums whitespace-nowrap";
  const deductions = item
    ? ((item.breakdown ?? []) as PayslipLine[]).filter(
        (l) => l.kind === "deduction" && Number(l.amount) > 0,
      )
    : [];

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border px-4 py-3">
        <div>
          <span className="text-base font-bold">
            <Latin>{person.full_name}</Latin>
          </span>{" "}
          <span className="text-sm text-muted-foreground">
            <Latin>{person.employee_code}</Latin> · <Latin>{department || "—"}</Latin>
          </span>
        </div>
        <div className="text-xs text-muted-foreground">
          Salary Rs {money(Number(person.monthly_salary ?? 0))} · duty {Number(person.duty_hours)} h
          {person.flexible_hours ? " · no fixed hours" : ""}
          {person.worker_type === "contractor" ? " · contract firm (billed once)" : ""}
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-secondary/60 text-muted-foreground">
            <tr>
              <th className="px-2 py-2 text-left font-semibold">Date</th>
              <th className="px-2 py-2 text-left font-semibold">Day</th>
              <th className="px-2 py-2 text-left font-semibold">Status</th>
              <th className={head}>Check in</th>
              <th className={head}>Check out</th>
              <th className={head}>Hours</th>
              <th className={head}>Duty h</th>
              <th className={head}>OT h</th>
              <th className={head}>Sunday/off h</th>
              <th className={head}>Late min</th>
              <th className={head}>Day pay</th>
              <th className={head}>OT pay</th>
              <th className={head}>Sunday pay</th>
              <th className={head}>Late deduction</th>
              <th className={head}>Day total</th>
              <th className="px-2 py-2 text-left font-semibold">Note</th>
            </tr>
          </thead>
          <tbody>
            {priced.map((d) => {
              const status = d.row?.status ?? null;
              return (
                <tr
                  key={d.date}
                  className={cn(
                    "border-t border-border/60",
                    d.sunday && "bg-amber-50/60 dark:bg-amber-500/5",
                    status === "absent" && "bg-red-50/60 dark:bg-red-500/5",
                  )}
                >
                  <td className="px-2 py-1.5 whitespace-nowrap">
                    {DATE.format(new Date(`${d.date}T00:00:00Z`))}
                  </td>
                  <td className="px-2 py-1.5">{WEEKDAY.format(new Date(`${d.date}T00:00:00Z`))}</td>
                  <td className="px-2 py-1.5 whitespace-nowrap">
                    {status ? (
                      (statusLabels[status as AttendanceStatus] ?? status)
                    ) : (
                      <span className="text-muted-foreground">No record</span>
                    )}
                    {d.row?.is_manual ? (
                      <span className="ml-1 text-muted-foreground">(manual)</span>
                    ) : null}
                  </td>
                  <td className={cell}>{clockTime(d.row?.first_in) || "—"}</td>
                  <td className={cell}>{clockTime(d.row?.last_out) || "—"}</td>
                  <td className={cell}>{hrs(d.hours)}</td>
                  <td className={cell}>{hrs(d.duty)}</td>
                  <td className={cell}>{hrs(d.overtime)}</td>
                  <td className={cell}>{d.offHoursText || hrs(d.offHours)}</td>
                  <td className={cell}>{d.lateMinutes > 0 ? d.lateMinutes : "—"}</td>
                  <td className={cell}>{rs(d.dayPay)}</td>
                  <td className={cell}>{rs(d.overtimePay)}</td>
                  <td className={cell}>{d.offPayText || rs(d.offPay)}</td>
                  <td className={cn(cell, d.lateDeduction > 0 && "text-red-600")}>
                    {d.lateDeduction > 0 ? `− Rs ${money(d.lateDeduction)}` : "—"}
                  </td>
                  <td className={cn(cell, "font-semibold")}>{rs(d.total)}</td>
                  <td
                    className="max-w-[16rem] truncate px-2 py-1.5 text-muted-foreground"
                    title={d.row?.note ?? ""}
                  >
                    {d.row?.note ?? ""}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot className="border-t-2 border-border bg-secondary/40 font-bold">
            <tr>
              <td className="px-2 py-2" colSpan={3}>
                Total · {totals.days} paid days
              </td>
              <td className={cell} colSpan={2} />
              <td className={cell}>{hrs(totals.hours)}</td>
              <td className={cell}>{hrs(totals.duty)}</td>
              <td className={cell}>{hrs(totals.overtime)}</td>
              <td className={cell}>{sundayText.hours || hrs(totals.offHours)}</td>
              <td className={cell}>{totals.lateMinutes || "—"}</td>
              <td className={cell}>{rs(totals.dayPay)}</td>
              <td className={cell}>{rs(totals.overtimePay)}</td>
              <td className={cell}>{sundayText.pay || rs(totals.offPay)}</td>
              <td className={cn(cell, totals.lateDeduction > 0 && "text-red-600")}>
                {totals.lateDeduction > 0 ? `− Rs ${money(totals.lateDeduction)}` : "—"}
              </td>
              <td className={cell}>{rs(totals.total)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      {item ? (
        <div className="flex flex-wrap gap-x-6 gap-y-1 border-t border-border px-4 py-3 text-sm">
          <span className="text-muted-foreground">
            Pay run{periodLabel ? ` · ${periodLabel}` : ""}:
          </span>
          {extras.map((l) => (
            <span key={`${l.code}-${l.label}`}>
              {l.label} + Rs {money(Number(l.amount))}
            </span>
          ))}
          <span>
            Gross <b>Rs {money(Number(item.gross))}</b>
          </span>
          {deductions.map((l) => (
            <span key={`${l.code}-${l.label}`} className="text-red-600">
              {l.label} − Rs {money(Number(l.amount))}
            </span>
          ))}
          <span className="text-red-600">
            All deductions − Rs {money(Number(item.deductions) + Number(item.tax ?? 0))}
          </span>
          <span>
            Net <b className="text-primary">Rs {money(Number(item.net))}</b>
          </span>
          {stale ? (
            <span className="w-full text-amber-700 dark:text-amber-400">
              Attendance or salary changed after this pay run was calculated. Recalculate the run to
              bring it up to date.
            </span>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}
