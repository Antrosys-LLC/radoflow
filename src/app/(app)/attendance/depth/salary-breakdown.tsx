import { Latin } from "@/components/latin";
import { dailyRate, overtimeRate, roundMoney, round2 } from "@/lib/payroll/hours";
import type { PayslipLine } from "@/lib/payroll/types";
import { cn } from "@/lib/utils";

/**
 * One person's pay, written out as the sum it is: what they attended, the rates
 * that follow from their salary, each rate times what it is paid for, and then
 * what the pay run added and took off.
 *
 * Nothing here is priced again. Every amount comes from the payroll engine or
 * the stored pay run; the "count × rate" beside one is shown only where it
 * actually gives that amount.
 */

export interface BreakdownPerson {
  monthly_salary: number;
  duty_hours: number;
  pay_class: string | null;
  hourly_rate: number | null;
  worker_type: string;
  payroll_exempt: boolean | null;
}

export interface BreakdownAttendance {
  attended: number;
  absent: number;
  leave: number;
  lateDays: number;
  lateMinutes: number;
  sundayDays: number;
  hours: number;
  duty: number;
  overtime: number;
  offHours: number;
}

export interface BreakdownPay {
  paidDays: number;
  dayPay: number;
  overtimePay: number;
  offPay: number;
  lateDeduction: number;
  total: number;
  fixed: boolean;
  sundayPayText: string;
}

export interface BreakdownRun {
  label: string | null;
  gross: number;
  tax: number;
  totalDeductions: number;
  net: number;
  /** Allowances and the like: pay that no date earns. */
  extras: PayslipLine[];
  deductions: PayslipLine[];
  stale: boolean;
}

const money = (value: number) => Math.round(value).toLocaleString("en-PK");
const rs = (value: number) => `Rs ${money(value)}`;
const exact = (value: number) =>
  `Rs ${value.toLocaleString("en-PK", { maximumFractionDigits: 2 })}`;

/** "22 days × Rs 1,000", or just the count where the product is not the amount. */
function times(count: number, unit: string, rate: number, amount: number): string {
  const label = `${round2(count)} ${unit}`;
  return Math.abs(count * rate - amount) <= 1 ? `${label} × ${exact(rate)}` : label;
}

export function SalaryBreakdown({
  person,
  daysInMonth,
  attendance,
  pay,
  run,
}: {
  person: BreakdownPerson;
  daysInMonth: number;
  attendance: BreakdownAttendance;
  pay: BreakdownPay;
  run: BreakdownRun | null;
}) {
  const salary = Number(person.monthly_salary ?? 0);
  const duty = Number(person.duty_hours) || 8;
  const monthly = (person.pay_class ?? "monthly") === "monthly";
  const perDay = dailyRate(salary, daysInMonth);
  const perHour = monthly ? overtimeRate(salary, daysInMonth) : Number(person.hourly_rate ?? 0);
  const contract = person.worker_type === "contractor";
  const unpriced = contract || Boolean(person.payroll_exempt);

  return (
    <div className="grid gap-px border-b border-border bg-border lg:grid-cols-[1fr_1fr_1.6fr]">
      <Block title="Attendance">
        <Line label="Days attended" value={String(attendance.attended)} />
        <Line label="Absent" value={String(attendance.absent)} />
        <Line label="Leave" value={String(attendance.leave)} />
        <Line
          label="Late arrivals"
          value={
            attendance.lateDays > 0 ? `${attendance.lateDays} (${attendance.lateMinutes} min)` : "0"
          }
        />
        <Line label="Sundays / holidays worked" value={String(attendance.sundayDays)} />
        <Line label="Hours worked" value={`${attendance.hours.toFixed(2)} h`} />
        <Line label="of which duty" value={`${attendance.duty.toFixed(2)} h`} muted />
        <Line label="of which overtime" value={`${attendance.overtime.toFixed(2)} h`} muted />
        <Line
          label="of which Sunday / holiday"
          value={`${attendance.offHours.toFixed(2)} h`}
          muted
        />
      </Block>

      <Block title="Rates">
        {monthly ? (
          <>
            <Line label="Monthly salary" value={rs(salary)} />
            <Line label="Daily rate" hint={`salary ÷ ${daysInMonth} days`} value={exact(perDay)} />
            <Line label="Overtime hour" hint="daily rate ÷ 8" value={exact(perHour)} />
            <Line
              label="Sunday duty hour"
              hint={`2 × daily rate ÷ ${duty} h`}
              value={exact(roundMoney((2 * perDay) / duty))}
            />
          </>
        ) : (
          <Line label="Hourly rate" value={exact(perHour)} />
        )}
        <Line label="Duty day" value={`${duty} h`} />
      </Block>

      <Block title="Salary calculation">
        {unpriced ? (
          <p className="text-muted-foreground">
            {contract
              ? "Contract firm: the department is billed once, so no pay is worked out per person."
              : "Not on payroll."}
          </p>
        ) : (
          <>
            <Line
              label={pay.fixed ? "Fixed salary" : "Day pay"}
              hint={
                pay.fixed
                  ? "paid for the period, not by the day"
                  : times(pay.paidDays, "days", perDay, pay.dayPay)
              }
              value={rs(pay.dayPay)}
            />
            <Line
              label="Overtime"
              hint={times(attendance.overtime, "h", perHour, pay.overtimePay)}
              value={`+ ${rs(pay.overtimePay)}`}
            />
            <Line
              label="Sunday / holiday"
              hint={pay.sundayPayText || `${attendance.offHours.toFixed(2)} h`}
              value={`+ ${rs(pay.offPay)}`}
            />
            <Line
              label="Late deduction"
              hint={`${attendance.lateMinutes} min late`}
              value={`− ${rs(pay.lateDeduction)}`}
              negative={pay.lateDeduction > 0}
            />
            <Total label="Earned from attendance" value={rs(pay.total)} strong={!run} />

            {run ? (
              <div className="pt-3">
                <p className="pb-1 text-xs font-semibold text-muted-foreground">
                  Pay run{run.label ? ` · ${run.label}` : ""}
                </p>
                {run.extras.map((l) => (
                  <Line
                    key={`${l.code}-${l.label}`}
                    label={l.label}
                    value={`+ ${rs(Number(l.amount))}`}
                  />
                ))}
                <Line label="Gross" value={rs(run.gross)} />
                {run.deductions.map((l) => (
                  <Line
                    key={`${l.code}-${l.label}`}
                    label={l.label}
                    value={`− ${rs(Number(l.amount))}`}
                    negative
                  />
                ))}
                {run.tax > 0 ? <Line label="Tax" value={`− ${rs(run.tax)}`} negative /> : null}
                <Line
                  label="All deductions"
                  value={`− ${rs(run.totalDeductions)}`}
                  negative={run.totalDeductions > 0}
                />
                <Total label="Net pay" value={rs(run.net)} strong />
                {run.stale ? (
                  <p className="pt-2 text-xs text-amber-700 dark:text-amber-400">
                    Attendance or salary changed after this pay run was calculated. Recalculate the
                    run to bring it up to date.
                  </p>
                ) : null}
              </div>
            ) : null}
          </>
        )}
      </Block>
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="bg-card px-4 py-3 text-sm">
      <h3 className="pb-2 text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
        {title}
      </h3>
      {children}
    </section>
  );
}

function Line({
  label,
  hint,
  value,
  muted,
  negative,
}: {
  label: string;
  hint?: string;
  value: string;
  muted?: boolean;
  negative?: boolean;
}) {
  return (
    <div className={cn("flex items-baseline justify-between gap-3 py-0.5", muted && "ps-3")}>
      <span className="min-w-0">
        <span className={cn(muted && "text-muted-foreground")}>{label}</span>
        {hint ? (
          <span className="block text-xs text-muted-foreground">
            <Latin>{hint}</Latin>
          </span>
        ) : null}
      </span>
      <span className={cn("whitespace-nowrap tabular-nums", negative && "text-red-600")}>
        <Latin>{value}</Latin>
      </span>
    </div>
  );
}

function Total({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="mt-1 flex items-baseline justify-between gap-3 border-t border-border pt-1.5 font-bold">
      <span>{label}</span>
      <span className={cn("whitespace-nowrap tabular-nums", strong && "text-lg text-primary")}>
        <Latin>{value}</Latin>
      </span>
    </div>
  );
}
