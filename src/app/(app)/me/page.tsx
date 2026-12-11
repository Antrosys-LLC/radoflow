import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, ClipboardCheck, Gauge, Users, UtensilsCrossed, Wallet } from "lucide-react";

import { Latin } from "@/components/latin";
import { Avatar, Card, SectionTitle, StatusBadge } from "@/components/ui-kit";
import { requireSession } from "@/lib/auth/session";
import { dictionaryFor } from "@/lib/i18n";
import type { AttendanceStatus, PayslipLine } from "@/lib/payroll/types";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { clockTime, formatDate, formatTime, todayInPakistan } from "@/lib/time";
import { cn } from "@/lib/utils";

import { CorrectionForm, LeaveForm, WithdrawLeave } from "./request-forms";

export const metadata: Metadata = {
  title: { absolute: "My Record | Rado Dyeing and Textile" },
  description: "Your own attendance, KPIs, payslips, canteen meals, requests and team.",
};

export const dynamic = "force-dynamic";

/**
 * Everything RadoFlow holds about the person signed in, and nobody else.
 *
 * Read with the person's own session, so the row policies — `profile_id =
 * auth.uid()` on attendance, payslips, meals, advances and loans — are what
 * limit it to them. The one exception is a pay period's dates and status:
 * `payroll_periods` is readable only with payroll.view, so those are read with
 * the service key for exactly the periods this person already has a payslip in.
 */

type Tab = "overview" | "attendance" | "pay" | "canteen" | "requests" | "team";
const TABS: readonly Tab[] = ["overview", "attendance", "pay", "canteen", "requests", "team"];

interface DayRow {
  work_date: string;
  first_in: string | null;
  last_out: string | null;
  regular_hours: number | string | null;
  ot_hours: number | string | null;
  day_type: string | null;
  status: string | null;
  minutes_late: number | null;
  is_late: boolean | null;
  note: string | null;
}

interface ItemRow {
  id: string;
  period_id: string;
  gross: number | string;
  deductions: number | string;
  tax: number | string;
  net: number | string;
  status: string;
  paid_at: string | null;
  paid_amount: number | string | null;
  breakdown: unknown;
  days_present: number | string | null;
  monthly_salary: number | string | null;
}

interface PeriodRow {
  id: string;
  period_start: string;
  period_end: string;
  status: string;
}

interface MealRow {
  id: string;
  served_on: string;
  claimed_at: string;
  price_pkr: number | string | null;
}

const num = (value: number | string | null | undefined) => Number(value ?? 0) || 0;
const money = (value: number) =>
  `Rs ${Math.round(value).toLocaleString("en-PK", { maximumFractionDigits: 0 })}`;
const hrs = (value: number) => (value > 0 ? value.toFixed(2) : "—");

const MONTH = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const WEEKDAY = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" });
const DAY = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" });

const monthName = (month: string) => MONTH.format(new Date(`${month}-01T00:00:00Z`));

function datesOfMonth(month: string, today: string): string[] {
  const out: string[] = [];
  for (let d = new Date(`${month}-01T00:00:00Z`); ; d.setUTCDate(d.getUTCDate() + 1)) {
    const iso = d.toISOString().slice(0, 10);
    if (!iso.startsWith(month) || iso > today) break;
    out.push(iso);
  }
  return out;
}

/** Every row of one person's table, a thousand at a time. */
async function readAll<T>(
  fetchPage: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await fetchPage(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) return rows;
  }
}

export default async function MyRecordPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; month?: string }>;
}) {
  const session = await requireSession();
  const t = dictionaryFor(session.profile.language);
  const m = t.myRecord;
  const params = await searchParams;
  const tab: Tab = TABS.includes(params.tab as Tab) ? (params.tab as Tab) : "overview";
  const today = todayInPakistan();
  const thisMonth = today.slice(0, 7);
  const supabase = await createClient();
  const me = session.userId;

  const [
    profileResult,
    departments,
    shifts,
    days,
    items,
    meals,
    adjustments,
    loans,
    leaveTypes,
    leaves,
    corrections,
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select(
        "monthly_salary, duty_hours, shift_id, department_id, designation, pay_class, requires_attendance, flexible_hours",
      )
      .eq("id", me)
      .single(),
    supabase.from("departments").select("id, name"),
    supabase.from("shifts").select("id, name"),
    readAll<DayRow>((from, to) =>
      supabase
        .from("attendance_days")
        .select(
          "work_date, first_in, last_out, regular_hours, ot_hours, day_type, status, minutes_late, is_late, note",
        )
        .eq("profile_id", me)
        .order("work_date", { ascending: false })
        .range(from, to),
    ),
    readAll<ItemRow>((from, to) =>
      supabase
        .from("payroll_items")
        .select(
          "id, period_id, gross, deductions, tax, net, status, paid_at, paid_amount, breakdown, days_present, monthly_salary",
        )
        .eq("profile_id", me)
        .order("computed_at", { ascending: false })
        .range(from, to),
    ),
    readAll<MealRow>((from, to) =>
      supabase
        .from("meal_claims")
        .select("id, served_on, claimed_at, price_pkr")
        .eq("profile_id", me)
        .order("claimed_at", { ascending: false })
        .range(from, to),
    ),
    supabase
      .from("salary_adjustments")
      .select("kind, amount, label, month")
      .eq("profile_id", me)
      .order("month", { ascending: false }),
    supabase
      .from("employee_loans")
      .select("id, principal, installment, installments, first_month, status")
      .eq("profile_id", me)
      .order("first_month", { ascending: false }),
    supabase.from("leave_types").select("id, name, is_active").eq("is_active", true).order("name"),
    supabase
      .from("leave_requests")
      .select(
        "id, leave_type_id, from_date, to_date, days, reason, status, decision_note, created_at",
      )
      .eq("profile_id", me)
      .order("created_at", { ascending: false }),
    supabase
      .from("change_requests")
      .select("id, title, summary, status, decision_note, created_at, apply_error")
      .eq("requested_by", me)
      .eq("kind", "attendance_correction")
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  const profile = profileResult.data;
  const loanRows = loans.data ?? [];
  const recoveries =
    loanRows.length === 0
      ? []
      : ((
          await supabase
            .from("loan_recoveries")
            .select("loan_id, month, amount")
            .in(
              "loan_id",
              loanRows.map((loan) => loan.id),
            )
        ).data ?? []);

  // Only the periods this person already has a payslip in.
  const periodIds = [...new Set(items.map((item) => item.period_id))];
  const periods = new Map<string, PeriodRow>();
  if (periodIds.length > 0) {
    const { data } = await createServiceClient()
      .from("payroll_periods")
      .select("id, period_start, period_end, status")
      .in("id", periodIds);
    for (const period of data ?? []) periods.set(period.id, period);
  }
  const payslips = items
    .map((item) => ({ item, period: periods.get(item.period_id) }))
    .filter((p): p is { item: ItemRow; period: PeriodRow } => Boolean(p.period))
    .sort((a, b) => b.period.period_start.localeCompare(a.period.period_start));

  // Every month the person has anything in, newest first.
  const months = [
    ...new Set([
      thisMonth,
      ...days.map((d) => d.work_date.slice(0, 7)),
      ...meals.map((meal) => meal.served_on.slice(0, 7)),
      ...payslips.map((p) => p.period.period_start.slice(0, 7)),
    ]),
  ].sort((a, b) => b.localeCompare(a));
  const month = months.includes(params.month ?? "") ? (params.month as string) : thisMonth;

  const firstRecord = days.at(-1)?.work_date ?? null;
  const departmentName = departments.data?.find((d) => d.id === profile?.department_id)?.name;
  const shiftName = shifts.data?.find((s) => s.id === profile?.shift_id)?.name;
  const arrangement =
    profile?.pay_class === "hourly"
      ? m.payHourly
      : profile?.requires_attendance === false
        ? m.payFixed
        : profile?.flexible_hours
          ? m.payFlexible
          : m.payShift;

  const href = (next: { tab?: Tab; month?: string }) => {
    const query = new URLSearchParams();
    query.set("tab", next.tab ?? tab);
    const nextMonth = next.month ?? month;
    if (nextMonth !== thisMonth) query.set("month", nextMonth);
    return `/me?${query.toString()}`;
  };

  return (
    <div className="space-y-5 pb-6">
      <Card className="p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-4">
          <Avatar name={session.profile.fullName} className="size-14 text-lg" />
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-bold tracking-tight text-foreground">
              <Latin>{session.profile.fullName}</Latin>
            </h1>
            <p className="text-sm text-muted-foreground">
              <Latin>{session.profile.employeeCode}</Latin>
              {profile?.designation ? ` · ${profile.designation}` : ""}
              {departmentName ? ` · ${departmentName}` : ""}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">{m.subtitle}</p>
          </div>
        </div>
        <dl className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Fact
            label={m.monthlySalary}
            value={<Latin>{money(num(profile?.monthly_salary))}</Latin>}
          />
          <Fact label={m.payArrangement} value={arrangement} />
          <Fact label={m.dutyHours} value={<Latin>{num(profile?.duty_hours) || "—"}</Latin>} />
          <Fact label={m.shift} value={shiftName ?? "—"} />
          <Fact
            label={m.firstRecord}
            value={<Latin>{firstRecord ? formatDate(`${firstRecord}T12:00:00Z`) : "—"}</Latin>}
          />
        </dl>
      </Card>

      <nav className="flex flex-wrap gap-2">
        {TABS.map((key) => (
          <Link
            key={key}
            href={href({ tab: key })}
            className={cn(
              "rounded-full px-4 py-2 text-sm font-semibold transition-colors",
              key === tab
                ? "bg-primary text-primary-foreground"
                : "bg-secondary text-muted-foreground hover:text-foreground",
            )}
          >
            {
              {
                overview: m.tabOverview,
                attendance: m.tabAttendance,
                pay: m.tabPay,
                canteen: m.tabCanteen,
                requests: m.tabRequests,
                team: m.tabTeam,
              }[key]
            }
          </Link>
        ))}
      </nav>

      {(tab === "attendance" || tab === "canteen") && (
        <div className="flex flex-wrap gap-2">
          {months.map((value) => (
            <Link
              key={value}
              href={href({ month: value })}
              className={cn(
                "rounded-xl border px-3 py-1.5 text-xs font-semibold",
                value === month
                  ? "border-primary bg-primary-soft text-primary"
                  : "border-border text-muted-foreground hover:text-foreground",
              )}
            >
              <Latin>{monthName(value)}</Latin>
            </Link>
          ))}
        </div>
      )}

      {tab === "attendance" && (
        <AttendanceTab
          m={m}
          days={days}
          month={month}
          today={today}
          months={months}
          meals={meals}
          payslips={payslips}
          href={href}
        />
      )}
      {tab === "pay" && (
        <PayTab
          m={m}
          payslips={payslips}
          adjustments={adjustments.data ?? []}
          loans={loanRows}
          recoveries={recoveries}
        />
      )}
      {tab === "canteen" && (
        <CanteenTab m={m} meals={meals} month={month} months={months} href={href} />
      )}
      {tab === "overview" && (
        <OverviewTab m={m} days={days} meals={meals} payslips={payslips} thisMonth={thisMonth} />
      )}
      {tab === "requests" && (
        <RequestsTab
          m={m}
          today={today}
          leaveTypes={leaveTypes.data ?? []}
          leaves={leaves.data ?? []}
          corrections={corrections.data ?? []}
        />
      )}
      {tab === "team" && <TeamTab m={m} departmentId={profile?.department_id ?? null} me={me} />}
    </div>
  );
}

type Words = ReturnType<typeof dictionaryFor>["myRecord"];

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-secondary/60 px-4 py-3">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-sm font-bold text-foreground">{value}</dd>
    </div>
  );
}

function Th({ children, end }: { children: React.ReactNode; end?: boolean }) {
  return (
    <th
      className={cn(
        "px-3 py-2 text-xs font-semibold text-muted-foreground",
        end ? "text-end" : "text-start",
      )}
    >
      {children}
    </th>
  );
}

function Td({
  children,
  end,
  className,
}: {
  children: React.ReactNode;
  end?: boolean;
  className?: string | undefined;
}) {
  return (
    <td
      className={cn("px-3 py-2 align-top tabular-nums", end ? "text-end" : "text-start", className)}
    >
      {children}
    </td>
  );
}

const STATUSES: readonly AttendanceStatus[] = [
  "present",
  "absent",
  "leave",
  "holiday",
  "off",
  "partial",
  "pending",
];
const toStatus = (value: string | null): AttendanceStatus =>
  STATUSES.includes(value as AttendanceStatus) ? (value as AttendanceStatus) : "pending";

function monthTotals(days: DayRow[]) {
  return days.reduce(
    (sum, d) => ({
      present: sum.present + (d.status === "present" || d.status === "partial" ? 1 : 0),
      absent: sum.absent + (d.status === "absent" ? 1 : 0),
      late: sum.late + (d.is_late ? 1 : 0),
      hours: sum.hours + num(d.regular_hours) + num(d.ot_hours),
      overtime: sum.overtime + num(d.ot_hours),
    }),
    { present: 0, absent: 0, late: 0, hours: 0, overtime: 0 },
  );
}

function AttendanceTab({
  m,
  days,
  month,
  today,
  months,
  meals,
  payslips,
  href,
}: {
  m: Words;
  days: DayRow[];
  month: string;
  today: string;
  months: string[];
  meals: MealRow[];
  payslips: { item: ItemRow; period: PeriodRow }[];
  href: (next: { month?: string }) => string;
}) {
  if (days.length === 0) {
    return (
      <Card>
        <p className="text-sm text-muted-foreground">{m.noAttendance}</p>
      </Card>
    );
  }
  const byDate = new Map(days.map((d) => [d.work_date, d]));
  const inMonth = days.filter((d) => d.work_date.startsWith(month));
  const totals = monthTotals(inMonth);
  const dates = datesOfMonth(month, today).reverse();

  return (
    <>
      <Card className="p-4 sm:p-6">
        <SectionTitle icon={CalendarClock} title={<Latin>{monthName(month)}</Latin>} />
        <dl className="mb-4 grid gap-3 sm:grid-cols-5">
          <Fact label={m.daysPresent} value={<Latin>{totals.present}</Latin>} />
          <Fact label={m.daysAbsent} value={<Latin>{totals.absent}</Latin>} />
          <Fact label={m.lateDays} value={<Latin>{totals.late}</Latin>} />
          <Fact label={m.hoursWorked} value={<Latin>{hrs(totals.hours)}</Latin>} />
          <Fact label={m.overtime} value={<Latin>{hrs(totals.overtime)}</Latin>} />
        </dl>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-border">
                <Th>{m.date}</Th>
                <Th>{m.status}</Th>
                <Th>{m.checkIn}</Th>
                <Th>{m.checkOut}</Th>
                <Th end>{m.hours}</Th>
                <Th end>{m.overtime}</Th>
                <Th end>{m.late}</Th>
                <Th>{m.note}</Th>
              </tr>
            </thead>
            <tbody>
              {dates.map((date) => {
                const d = byDate.get(date);
                const when = new Date(`${date}T00:00:00Z`);
                return (
                  <tr key={date} className="border-b border-border/60 last:border-0">
                    <Td>
                      <Latin>
                        {WEEKDAY.format(when)} {DAY.format(when)}
                      </Latin>
                    </Td>
                    <Td>
                      {d ? (
                        <StatusBadge status={toStatus(d.status)} />
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          {when.getUTCDay() === 0 ? m.offDay : m.noRecord}
                        </span>
                      )}
                    </Td>
                    <Td>
                      <Latin>{d?.first_in ? clockTime(d.first_in) : "—"}</Latin>
                    </Td>
                    <Td>
                      <Latin>{d?.last_out ? clockTime(d.last_out) : "—"}</Latin>
                    </Td>
                    <Td end>
                      <Latin>{d ? hrs(num(d.regular_hours) + num(d.ot_hours)) : "—"}</Latin>
                    </Td>
                    <Td end>
                      <Latin>{d ? hrs(num(d.ot_hours)) : "—"}</Latin>
                    </Td>
                    <Td end className={d?.is_late ? "text-warning" : undefined}>
                      <Latin>{d?.is_late ? `${d.minutes_late ?? 0}m` : "—"}</Latin>
                    </Td>
                    <Td className="text-xs text-muted-foreground">{d?.note ?? ""}</Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="p-4 sm:p-6">
        <SectionTitle icon={CalendarClock} title={m.allMonths} />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-border">
                <Th>{m.month}</Th>
                <Th end>{m.daysPresent}</Th>
                <Th end>{m.daysAbsent}</Th>
                <Th end>{m.lateDays}</Th>
                <Th end>{m.hoursWorked}</Th>
                <Th end>{m.overtime}</Th>
                <Th end>{m.meals}</Th>
                <Th end>{m.net}</Th>
              </tr>
            </thead>
            <tbody>
              {months.map((value) => {
                const s = monthTotals(days.filter((d) => d.work_date.startsWith(value)));
                const mealCount = meals.filter((meal) => meal.served_on.startsWith(value)).length;
                const slip = payslips.find((p) => p.period.period_start.startsWith(value));
                return (
                  <tr key={value} className="border-b border-border/60 last:border-0">
                    <Td>
                      <Link
                        href={href({ month: value })}
                        className="font-semibold text-primary hover:underline"
                      >
                        <Latin>{monthName(value)}</Latin>
                      </Link>
                    </Td>
                    <Td end>
                      <Latin>{s.present}</Latin>
                    </Td>
                    <Td end>
                      <Latin>{s.absent}</Latin>
                    </Td>
                    <Td end>
                      <Latin>{s.late}</Latin>
                    </Td>
                    <Td end>
                      <Latin>{hrs(s.hours)}</Latin>
                    </Td>
                    <Td end>
                      <Latin>{hrs(s.overtime)}</Latin>
                    </Td>
                    <Td end>
                      <Latin>{mealCount || "—"}</Latin>
                    </Td>
                    <Td end>
                      <Latin>{slip ? money(num(slip.item.net)) : "—"}</Latin>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

function slipStatus(m: Words, item: ItemRow) {
  if (item.paid_at || item.status === "paid")
    return { text: m.statusPaid, cls: "bg-success-soft text-success" };
  if (item.status === "approved") return { text: m.statusApproved, cls: "bg-info-soft text-info" };
  return { text: m.statusDraft, cls: "bg-warning-soft text-warning" };
}

function PayTab({
  m,
  payslips,
  adjustments,
  loans,
  recoveries,
}: {
  m: Words;
  payslips: { item: ItemRow; period: PeriodRow }[];
  adjustments: { kind: string; amount: number | string; label: string | null; month: string }[];
  loans: {
    id: string;
    principal: number | string;
    installment: number | string;
    installments: number | null;
    first_month: string;
    status: string;
  }[];
  recoveries: { loan_id: string; month: string; amount: number | string }[];
}) {
  return (
    <>
      <Card className="p-4 sm:p-6">
        <SectionTitle icon={Wallet} title={m.payslips} />
        {payslips.length === 0 ? (
          <p className="text-sm text-muted-foreground">{m.noPayslips}</p>
        ) : (
          <div className="space-y-4">
            {payslips.map(({ item, period }) => {
              const lines = Array.isArray(item.breakdown) ? (item.breakdown as PayslipLine[]) : [];
              const earnings = lines.filter((line) => line.kind !== "deduction");
              const deductions = lines.filter((line) => line.kind === "deduction");
              const status = slipStatus(m, item);
              const final =
                Boolean(item.paid_at) || item.status === "approved" || item.status === "paid";
              return (
                <details
                  key={item.id}
                  className="rounded-2xl border border-border p-4"
                  open={payslips[0]?.item.id === item.id}
                >
                  <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-3">
                    <span className="font-semibold text-foreground">
                      <Latin>{monthName(period.period_start.slice(0, 7))}</Latin>
                    </span>
                    <span className="flex items-center gap-3">
                      <span
                        className={cn("rounded-full px-3 py-1 text-xs font-semibold", status.cls)}
                      >
                        {status.text}
                      </span>
                      <span className="text-sm font-bold tabular-nums">
                        <Latin>{money(num(item.net))}</Latin>
                      </span>
                    </span>
                  </summary>
                  {!final && <p className="mt-2 text-xs text-muted-foreground">{m.draftHint}</p>}
                  {item.paid_at && (
                    <p className="mt-2 text-xs text-muted-foreground">
                      {m.paidOn}: <Latin>{formatDate(item.paid_at)}</Latin>
                    </p>
                  )}
                  <div className="mt-3 grid gap-4 md:grid-cols-2">
                    <Lines
                      title={m.earnings}
                      lines={earnings}
                      total={num(item.gross)}
                      totalLabel={m.gross}
                    />
                    <Lines
                      title={m.deductions}
                      lines={deductions}
                      total={num(item.deductions) + num(item.tax)}
                      totalLabel={m.total}
                    />
                  </div>
                  <div className="mt-3 flex justify-between rounded-xl bg-primary-soft px-4 py-2 text-sm font-bold text-primary">
                    <span>{m.net}</span>
                    <Latin>{money(num(item.net))}</Latin>
                  </div>
                </details>
              );
            })}
          </div>
        )}
      </Card>

      <Card className="p-4 sm:p-6">
        <SectionTitle icon={Wallet} title={m.advancesLoans} />
        {adjustments.length === 0 && loans.length === 0 ? (
          <p className="text-sm text-muted-foreground">{m.noAdjustments}</p>
        ) : (
          <div className="space-y-4">
            {adjustments.length > 0 && (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border">
                    <Th>{m.month}</Th>
                    <Th>{m.adjustments}</Th>
                    <Th end>{m.principal}</Th>
                  </tr>
                </thead>
                <tbody>
                  {adjustments.map((a, i) => (
                    <tr key={i} className="border-b border-border/60 last:border-0">
                      <Td>
                        <Latin>{monthName(a.month.slice(0, 7))}</Latin>
                      </Td>
                      <Td>{a.label ?? a.kind}</Td>
                      <Td end>
                        <Latin>{money(num(a.amount))}</Latin>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {loans.length > 0 && (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border">
                    <Th>{m.loan}</Th>
                    <Th end>{m.principal}</Th>
                    <Th end>{m.installment}</Th>
                    <Th end>{m.repaid}</Th>
                    <Th end>{m.remaining}</Th>
                  </tr>
                </thead>
                <tbody>
                  {loans.map((loan) => {
                    const repaid = recoveries
                      .filter((r) => r.loan_id === loan.id)
                      .reduce((sum, r) => sum + num(r.amount), 0);
                    return (
                      <tr key={loan.id} className="border-b border-border/60 last:border-0">
                        <Td>
                          <Latin>{monthName(loan.first_month.slice(0, 7))}</Latin>
                        </Td>
                        <Td end>
                          <Latin>{money(num(loan.principal))}</Latin>
                        </Td>
                        <Td end>
                          <Latin>{money(num(loan.installment))}</Latin>
                        </Td>
                        <Td end>
                          <Latin>{money(repaid)}</Latin>
                        </Td>
                        <Td end>
                          <Latin>{money(Math.max(0, num(loan.principal) - repaid))}</Latin>
                        </Td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}
      </Card>
    </>
  );
}

function Lines({
  title,
  lines,
  total,
  totalLabel,
}: {
  title: string;
  lines: PayslipLine[];
  total: number;
  totalLabel: string;
}) {
  return (
    <div>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {title}
      </h3>
      <ul className="space-y-1 text-sm">
        {lines.map((line, i) => (
          <li key={`${line.code}-${i}`} className="flex justify-between gap-3">
            <span className="text-foreground">
              <Latin>{line.label}</Latin>
            </span>
            <span className="tabular-nums">
              <Latin>{money(line.amount)}</Latin>
            </span>
          </li>
        ))}
        <li className="flex justify-between gap-3 border-t border-border pt-1 font-semibold">
          <span>{totalLabel}</span>
          <Latin>{money(total)}</Latin>
        </li>
      </ul>
    </div>
  );
}

function CanteenTab({
  m,
  meals,
  month,
  months,
  href,
}: {
  m: Words;
  meals: MealRow[];
  month: string;
  months: string[];
  href: (next: { month?: string }) => string;
}) {
  if (meals.length === 0) {
    return (
      <Card>
        <p className="text-sm text-muted-foreground">{m.noMeals}</p>
      </Card>
    );
  }
  const inMonth = meals.filter((meal) => meal.served_on.startsWith(month));
  const cost = inMonth.reduce((sum, meal) => sum + num(meal.price_pkr), 0);

  return (
    <>
      <Card className="p-4 sm:p-6">
        <SectionTitle
          icon={UtensilsCrossed}
          title={<Latin>{monthName(month)}</Latin>}
          subtitle={
            <Latin>
              {m.mealsCount.replace("{count}", String(inMonth.length))} · {money(cost)}
            </Latin>
          }
        />
        {inMonth.length === 0 ? (
          <p className="text-sm text-muted-foreground">{m.noMeals}</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border">
                <Th>{m.date}</Th>
                <Th>{m.servedAt}</Th>
                <Th end>{m.price}</Th>
              </tr>
            </thead>
            <tbody>
              {inMonth.map((meal) => {
                const when = new Date(`${meal.served_on}T00:00:00Z`);
                return (
                  <tr key={meal.id} className="border-b border-border/60 last:border-0">
                    <Td>
                      <Latin>
                        {WEEKDAY.format(when)} {DAY.format(when)}
                      </Latin>
                    </Td>
                    <Td>
                      <Latin>{formatTime(meal.claimed_at)}</Latin>
                    </Td>
                    <Td end>
                      <Latin>{meal.price_pkr == null ? "—" : money(num(meal.price_pkr))}</Latin>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>

      <Card className="p-4 sm:p-6">
        <SectionTitle icon={UtensilsCrossed} title={m.allMonths} />
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border">
              <Th>{m.month}</Th>
              <Th end>{m.meals}</Th>
              <Th end>{m.mealCost}</Th>
            </tr>
          </thead>
          <tbody>
            {months.map((value) => {
              const list = meals.filter((meal) => meal.served_on.startsWith(value));
              if (list.length === 0) return null;
              return (
                <tr key={value} className="border-b border-border/60 last:border-0">
                  <Td>
                    <Link
                      href={href({ month: value })}
                      className="font-semibold text-primary hover:underline"
                    >
                      <Latin>{monthName(value)}</Latin>
                    </Link>
                  </Td>
                  <Td end>
                    <Latin>{list.length}</Latin>
                  </Td>
                  <Td end>
                    <Latin>{money(list.reduce((sum, meal) => sum + num(meal.price_pkr), 0))}</Latin>
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
    </>
  );
}

function previousMonth(month: string): string {
  const d = new Date(`${month}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - 1);
  return d.toISOString().slice(0, 7);
}

/** The month's figures that say how somebody is doing. */
function kpisFor(days: DayRow[], meals: MealRow[], month: string) {
  const inMonth = days.filter((d) => d.work_date.startsWith(month));
  const attended = inMonth.filter((d) => d.status === "present" || d.status === "partial");
  const counted = attended.length + inMonth.filter((d) => d.status === "absent").length;
  const late = inMonth.filter((d) => d.is_late).length;
  const hours = attended.reduce((sum, d) => sum + num(d.regular_hours) + num(d.ot_hours), 0);
  return {
    attendance: counted > 0 ? Math.round((attended.length / counted) * 100) : null,
    onTime:
      attended.length > 0 ? Math.round(((attended.length - late) / attended.length) * 100) : null,
    avgHours: attended.length > 0 ? hours / attended.length : null,
    overtime: inMonth.reduce((sum, d) => sum + num(d.ot_hours), 0),
    late,
    meals: meals.filter((meal) => meal.served_on.startsWith(month)).length,
  };
}

function OverviewTab({
  m,
  days,
  meals,
  payslips,
  thisMonth,
}: {
  m: Words;
  days: DayRow[];
  meals: MealRow[];
  payslips: { item: ItemRow; period: PeriodRow }[];
  thisMonth: string;
}) {
  const now = kpisFor(days, meals, thisMonth);
  const before = kpisFor(days, meals, previousMonth(thisMonth));
  const pct = (value: number | null) => (value == null ? "—" : `${value}%`);
  const rows: { label: string; now: string; before: string; tone?: "good" | "bad" }[] = [
    { label: m.kpiAttendance, now: pct(now.attendance), before: pct(before.attendance) },
    { label: m.kpiOnTime, now: pct(now.onTime), before: pct(before.onTime) },
    {
      label: m.kpiAvgHours,
      now: now.avgHours == null ? "—" : now.avgHours.toFixed(1),
      before: before.avgHours == null ? "—" : before.avgHours.toFixed(1),
    },
    { label: m.kpiOvertime, now: hrs(now.overtime), before: hrs(before.overtime) },
    { label: m.kpiLate, now: String(now.late), before: String(before.late) },
    { label: m.kpiMeals, now: String(now.meals), before: String(before.meals) },
  ];
  const latest = payslips[0];

  return (
    <Card className="p-4 sm:p-6">
      <SectionTitle icon={Gauge} title={m.tabOverview} subtitle={m.kpiHint} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((row) => (
          <div key={row.label} className="rounded-2xl bg-secondary/60 px-4 py-3">
            <p className="text-xs font-medium text-muted-foreground">{row.label}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-foreground">
              <Latin>{row.now}</Latin>
            </p>
            <p className="text-xs text-muted-foreground">
              {m.lastMonth}: <Latin>{row.before}</Latin>
            </p>
          </div>
        ))}
        {latest && (
          <div className="rounded-2xl bg-primary-soft px-4 py-3">
            <p className="text-xs font-medium text-primary">{m.kpiNet}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-primary">
              <Latin>{money(num(latest.item.net))}</Latin>
            </p>
            <p className="text-xs text-primary">
              <Latin>{monthName(latest.period.period_start.slice(0, 7))}</Latin>
            </p>
          </div>
        )}
      </div>
    </Card>
  );
}

function requestStatus(m: Words, status: string) {
  switch (status) {
    case "approved":
      return { text: m.statusApproved, cls: "bg-success-soft text-success" };
    case "rejected":
      return { text: m.statusRejected, cls: "bg-absent-soft text-absent" };
    case "cancelled":
      return { text: m.statusCancelled, cls: "bg-secondary text-muted-foreground" };
    default:
      return { text: m.statusPending, cls: "bg-warning-soft text-warning" };
  }
}

function Pill({ status }: { status: { text: string; cls: string } }) {
  return (
    <span className={cn("rounded-full px-3 py-1 text-xs font-semibold", status.cls)}>
      {status.text}
    </span>
  );
}

function RequestsTab({
  m,
  today,
  leaveTypes,
  leaves,
  corrections,
}: {
  m: Words;
  today: string;
  leaveTypes: { id: string; name: string }[];
  leaves: {
    id: string;
    leave_type_id: string;
    from_date: string;
    to_date: string;
    days: number | string;
    reason: string | null;
    status: string;
    decision_note: string | null;
  }[];
  corrections: {
    id: string;
    title: string;
    summary: string | null;
    status: string;
    decision_note: string | null;
    created_at: string;
  }[];
}) {
  const typeName = new Map(leaveTypes.map((type) => [type.id, type.name]));
  return (
    <>
      <Card className="p-4 sm:p-6">
        <SectionTitle icon={ClipboardCheck} title={m.askCorrection} subtitle={m.correctionNote} />
        <CorrectionForm today={today} />
        <h3 className="mb-2 mt-6 text-sm font-semibold text-foreground">{m.corrections}</h3>
        {corrections.length === 0 ? (
          <p className="text-sm text-muted-foreground">{m.noCorrections}</p>
        ) : (
          <ul className="space-y-2">
            {corrections.map((c) => (
              <li key={c.id} className="rounded-xl border border-border px-3 py-2 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">
                    <Latin>{c.title}</Latin>
                  </span>
                  <Pill status={requestStatus(m, c.status)} />
                </div>
                {c.summary && <p className="mt-1 text-xs text-muted-foreground">{c.summary}</p>}
                {c.decision_note && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {m.decisionNote}: {c.decision_note}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="p-4 sm:p-6">
        <SectionTitle icon={ClipboardCheck} title={m.askLeave} />
        {leaveTypes.length === 0 ? (
          <p className="text-sm text-muted-foreground">{m.noLeaveTypes}</p>
        ) : (
          <LeaveForm types={leaveTypes} today={today} />
        )}
        <h3 className="mb-2 mt-6 text-sm font-semibold text-foreground">{m.leaveRequests}</h3>
        {leaves.length === 0 ? (
          <p className="text-sm text-muted-foreground">{m.noLeave}</p>
        ) : (
          <ul className="space-y-2">
            {leaves.map((leave) => (
              <li key={leave.id} className="rounded-xl border border-border px-3 py-2 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">
                    {typeName.get(leave.leave_type_id) ?? m.leaveRequests} ·{" "}
                    <Latin>
                      {formatDate(`${leave.from_date}T12:00:00Z`)}
                      {leave.to_date !== leave.from_date
                        ? ` – ${formatDate(`${leave.to_date}T12:00:00Z`)}`
                        : ""}{" "}
                      ({num(leave.days)} {m.days})
                    </Latin>
                  </span>
                  <span className="flex items-center gap-3">
                    {leave.status === "pending" && <WithdrawLeave id={leave.id} />}
                    <Pill status={requestStatus(m, leave.status)} />
                  </span>
                </div>
                {leave.reason && (
                  <p className="mt-1 text-xs text-muted-foreground">{leave.reason}</p>
                )}
                {leave.decision_note && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {m.decisionNote}: {leave.decision_note}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

/**
 * The people in the person's own department, from the pay-free directory —
 * whose row policy already shows a person their own department and nothing
 * else of the factory. Name, code, designation; never pay or attendance.
 */
async function TeamTab({
  m,
  departmentId,
  me,
}: {
  m: Words;
  departmentId: string | null;
  me: string;
}) {
  const supabase = await createClient();
  const { data } = departmentId
    ? await supabase
        .from("employee_directory")
        .select("id, full_name, employee_code, designation, status")
        .eq("department_id", departmentId)
        .eq("status", "active")
        .order("full_name")
    : { data: [] };
  const team = (data ?? []).filter((person) => person.id !== me);

  return (
    <Card className="p-4 sm:p-6">
      <SectionTitle
        icon={Users}
        title={m.team}
        subtitle={<Latin>{m.teamCount.replace("{count}", String(team.length))}</Latin>}
      />
      {team.length === 0 ? (
        <p className="text-sm text-muted-foreground">{m.noTeam}</p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {team.map((person) => (
            <li
              key={person.id}
              className="flex items-center gap-3 rounded-xl bg-secondary/60 px-3 py-2"
            >
              <Avatar name={person.full_name ?? ""} />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-foreground">
                  <Latin>{person.full_name}</Latin>
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  <Latin>{person.employee_code}</Latin>
                  {person.designation ? ` · ${person.designation}` : ""}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
