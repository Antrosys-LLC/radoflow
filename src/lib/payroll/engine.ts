import { applyComponents } from "./components";
import {
  accumulateHours,
  countWorkingDays,
  creditedDays,
  dailyRate as dailyRateOf,
  daysInMonthOf,
  excessHours,
  isSunday,
  overtimeRate,
  paidOffDates,
  roundMoney,
  secondDutyHours,
  splitDayHours,
  sundayPay as sundayPayOf,
  type DutyTerms,
} from "./hours";
import { sundayLineLabel } from "./sunday-text";
import { calculateLatePenalties } from "./late";
import type {
  AttendanceDay,
  Employee,
  HourBuckets,
  LatePenaltyTier,
  PayComponent,
  PayRule,
  PayrollResult,
  PayslipLine,
} from "./types";

export interface PayrollInput {
  employee: Employee;
  rule: PayRule;
  /** The employee's attendance for every date in the period. */
  days: readonly AttendanceDay[];
  /** Site-level and per-person earnings, deductions and taxes. */
  components?: readonly PayComponent[];
  /** Late-arrival penalty ladder in force for this person's shift. */
  latePenaltyTiers?: readonly LatePenaltyTier[];
  /**
   * Calendar days in the period's month — the divisor behind the daily rate.
   *
   * Optional because it can be read off the attendance itself, which is what
   * every caller but the payroll runner wants. The runner passes it explicitly
   * from the period, so a month where nobody attended still prices correctly.
   */
  daysInMonth?: number;
  /**
   * Calendar days the period covers, both ends included.
   *
   * Only someone paid without attendance needs it: their salary is for the
   * month, so a nine-day period pays nine days of it rather than all of it.
   * Omitted, the whole month is assumed — what a monthly run always was.
   */
  periodDays?: number;
  /**
   * How many days of the month this person was on the books — a joiner's days
   * from joining, a resigner's up to the day they left. Only a fixed salary
   * reads it: an attendance-based person is already paid for the days worked.
   * Omitted, they were there the whole month.
   */
  employedDays?: number;
  /**
   * The dates in the period this person's working calendar calls off
   * (`off_dates()`), inside the days they were employed. Only someone with
   * `paidOffDays` reads it: an off day they spent at home has no attendance
   * row, and is paid all the same.
   */
  offDates?: readonly string[];
}

/**
 * The divisor for the daily rate: 28, 29, 30 or 31.
 *
 * Falls back to the month of the first attendance row, then to 30. A period
 * always sits inside one month, so the first row is as good as any.
 */
function resolveDaysInMonth(input: PayrollInput): number {
  if (input.daysInMonth && input.daysInMonth > 0) return input.daysInMonth;
  const first = input.days[0];
  return first ? daysInMonthOf(first.workDate) : 30;
}

interface DayCounts {
  present: number;
  absent: number;
  leave: number;
  /** Days the factory expected work — used to prorate monthly salary. */
  expected: number;
}

function countDays(days: readonly AttendanceDay[]): DayCounts {
  const counts: DayCounts = { present: 0, absent: 0, leave: 0, expected: 0 };

  for (const day of days) {
    const isWorkingDay =
      day.dayType === "workday" ||
      day.dayType === "special_working" ||
      day.dayType === "weekend_working";

    if (isWorkingDay) counts.expected += 1;

    switch (day.status) {
      case "present":
      case "partial":
        counts.present += 1;
        break;
      case "absent":
        counts.absent += 1;
        break;
      case "leave":
        counts.leave += 1;
        break;
      default:
        break;
    }
  }

  return counts;
}

/**
 * The rupee rate for a day, letting a one-off calendar rate beat the standing
 * one — e.g. a single Sunday shift agreed at a special rate.
 */
function rateFor(day: AttendanceDay, fallback: number): number {
  return day.overrideHourlyRate != null && day.overrideHourlyRate > 0
    ? day.overrideHourlyRate
    : fallback;
}

/**
 * Weekend and holiday pay is summed per day rather than from the period
 * totals, because each date may carry its own agreed rate.
 */
function premiumPay(
  days: readonly AttendanceDay[],
  rule: PayRule,
  weekendRate: number,
  holidayRate: number,
  terms: DutyTerms = {},
): { weekendPay: number; holidayPay: number } {
  let weekendPay = 0;
  let holidayPay = 0;

  for (const day of days) {
    const buckets = splitDayHours(day, rule, undefined, terms);
    if (buckets.weekend > 0) {
      weekendPay += buckets.weekend * rateFor(day, weekendRate);
    }
    if (buckets.holiday > 0) {
      holidayPay += buckets.holiday * rateFor(day, holidayRate);
    }
  }

  return { weekendPay: roundMoney(weekendPay), holidayPay: roundMoney(holidayPay) };
}

/**
 * Every date in the period where the overtime ceiling is dropping hours.
 *
 * Computed once here, from the same `days` the rest of the engine already
 * walks, rather than asking a caller to run a second pass over attendance —
 * so a payroll run gets this for free alongside every other total.
 */
function flaggedDaysOf(
  days: readonly AttendanceDay[],
  rule: PayRule,
  dutyHours: number,
  terms: DutyTerms,
): { workDate: string; hours: number }[] {
  const flagged: { workDate: string; hours: number }[] = [];
  for (const day of days) {
    const hours = excessHours(day, rule, dutyHours, terms);
    if (hours > 0) flagged.push({ workDate: day.workDate, hours });
  }
  return flagged;
}

/**
 * Calculates one person's pay for one period.
 *
 * The two pay classes differ only in how base pay is derived:
 *  - hourly staff are paid for the hours the biometric terminal recorded;
 *  - monthly staff receive their contracted salary, prorated for unpaid
 *    absence only when they are flagged as requiring attendance.
 *
 * Overtime, weekend and holiday premiums work identically for both, so a
 * monthly supervisor who works a Sunday shift is still paid for it.
 */
export function calculatePayroll(input: PayrollInput): PayrollResult {
  const { employee, rule, components = [], latePenaltyTiers = [] } = input;

  /*
   * A contract firm is billed once for the whole department, so pricing one of
   * its people would double-charge whatever the firm agreed. An exempt person
   * draws nothing here at all. Both are filtered out in `run.ts`; throwing
   * rather than returning an empty result means a future caller that forgets
   * cannot quietly produce a payslip that should not exist.
   */
  if (employee.workerType === "contractor") {
    throw new Error(
      `${employee.fullName} is a contractor — their firm is billed through payroll_contract_items, not priced per person.`,
    );
  }
  if (employee.payrollExempt) {
    throw new Error(`${employee.fullName} is exempt from payroll and must not be priced.`);
  }

  const dutyHours = employee.dutyHours ?? rule.standardHoursPerDay;

  /*
   * A fixed salary with no overtime is the whole arrangement: the month's
   * salary and nothing calculated from attendance — no Sunday, overtime,
   * holiday, second duty or lateness (the office's decision, 2026-12-10; the
   * imam, the GM). Their punches are still recorded and counted, never priced.
   * A fixed salary that does earn overtime (Shahid Hussain) keeps the extras.
   */
  const salaryOnly =
    employee.payClass === "monthly" &&
    !employee.requiresAttendance &&
    employee.overtimeEligible === false;
  const days = salaryOnly ? [] : input.days;

  const terms = {
    overtimeEligible: employee.overtimeEligible ?? true,
    sundayPolicy: employee.sundayPolicy ?? ("off" as const),
    paidOffDays: employee.paidOffDays ?? false,
  };

  const hours: HourBuckets = accumulateHours(days, rule, dutyHours, terms);
  const counts = countDays(input.days);
  // A fixed salary already covers every day of the month, off days included.
  const fixedSalary = employee.payClass === "monthly" && !employee.requiresAttendance;
  const offDays = fixedSalary ? [] : paidOffDates(days, input.offDates, terms.paidOffDays);
  const workingDays = countWorkingDays(days);
  const flaggedDays = flaggedDaysOf(days, rule, dutyHours, terms);
  const flaggedHours = roundMoney(flaggedDays.reduce((total, d) => total + d.hours, 0));
  const lines: PayslipLine[] = [];

  const daysInMonth = resolveDaysInMonth(input);
  const perDay = dailyRateOf(employee.monthlySalary, daysInMonth);

  const isMonthly = employee.payClass === "monthly";
  const hourlyRate = isMonthly
    ? overtimeRate(employee.monthlySalary, daysInMonth)
    : employee.hourlyRate;

  // ---- Base pay -----------------------------------------------------------
  let basePay: number;

  if (isMonthly) {
    if (!employee.requiresAttendance) {
      /*
       * Not tracked by the terminal: the whole contracted salary, whatever part
       * of the month the run covers. The office pays these people their stated
       * figure every run; it is not earned by the day. The one cut is for a
       * month they did not stay: a joiner or resigner is paid their days.
       */
      const employed =
        input.employedDays === undefined ? daysInMonth : Math.min(input.employedDays, daysInMonth);
      if (employed >= daysInMonth) {
        basePay = roundMoney(employee.monthlySalary);
        lines.push({ code: "BASIC", label: "Monthly salary", kind: "base", amount: basePay });
      } else {
        // Joined or left partway through the month: the days they were here.
        basePay = roundMoney(perDay * employed);
        lines.push({
          code: "BASIC",
          label: `Fixed salary for ${employed} of ${daysInMonth} days`,
          kind: "base",
          rate: perDay,
          amount: basePay,
        });
      }
    } else if (employee.flexibleHours) {
      /*
       * No fixed in or out time: paid for the duty hours completed, whenever
       * they were worked. A day of four hours against an eight-hour duty earns
       * half a day, not a whole one for having turned up.
       */
      const credited = creditedDays(days, rule, dutyHours);
      basePay = roundMoney(perDay * credited);
      lines.push({
        code: "BASIC",
        label: `Salary for ${credited} day${credited === 1 ? "" : "s"} of hours completed`,
        kind: "base",
        rate: perDay,
        amount: basePay,
      });
    } else {
      /*
       * Pay is built up from the days worked rather than docked down from the
       * salary. Absence is not a deduction — it is simply a day that was never
       * earned — so the payslip shows one multiplication a worker can check
       * against a calendar, instead of a full salary followed by a clawback.
       */
      basePay = roundMoney(perDay * workingDays);
      lines.push({
        code: "BASIC",
        label: `Salary for ${workingDays} working day${workingDays === 1 ? "" : "s"}`,
        kind: "base",
        rate: perDay,
        amount: basePay,
      });
    }
  } else {
    basePay = roundMoney(hours.regular * hourlyRate);
    lines.push({
      code: "REGULAR",
      label: "Regular hours",
      kind: "base",
      hours: hours.regular,
      rate: hourlyRate,
      amount: basePay,
    });
  }

  /*
   * An off Sunday — and, for somebody marked `paid_off_days`, any off day — is
   * worth at least one day of duty salary. Stayed at home, it pays exactly
   * that: "Sunday x 1". Worked, it is the ordinary off-day double on the
   * Sunday line, and this tops it up only when a short shift doubled comes to
   * less than the day at home. A full duty worked is two days, no top-up.
   */
  let paidOff = 0;
  let paidOffSundays = 0;
  if (offDays.length > 0) {
    const rate = isMonthly ? perDay : roundMoney(hourlyRate * dutyHours);
    const hourly = dutyHours > 0 ? rate / dutyHours : 0;
    const recorded = new Map(days.map((d) => [d.workDate, d]));
    let amount = 0;
    for (const date of offDays) {
      const day = recorded.get(date);
      const doubled = day
        ? sundayPayOf([day], rule, dutyHours, terms, { dutyHourly: hourly, overtime: 0 }).amount
        : 0;
      const topUp = Math.max(0, rate - doubled);
      if (topUp > 0) {
        amount += topUp;
        paidOff += 1;
        if (isSunday(date)) paidOffSundays += 1;
      }
    }
    amount = roundMoney(amount);
    if (amount > 0) {
      basePay = roundMoney(basePay + amount);
      lines.push({
        code: "PAID_OFF",
        label: `${paidOffSundays === paidOff ? "Sunday" : "Day off"} x 1 (${paidOff} day${paidOff === 1 ? "" : "s"})`,
        kind: "base",
        days: paidOff,
        rate,
        amount,
      });
    }
  }

  // Base pay counts a date once; a marked second duty is paid on top. Hourly
  // staff already have those hours in `hours.regular`.
  const secondHours = isMonthly ? secondDutyHours(days, rule, dutyHours, terms) : 0;
  if (secondHours > 0 && dutyHours > 0) {
    const amount = roundMoney((secondHours * perDay) / dutyHours);
    basePay = roundMoney(basePay + amount);
    lines.push({
      code: "SECOND_DUTY",
      label: `Second duty (${secondHours} h)`,
      kind: "base",
      hours: secondHours,
      amount,
    });
  }

  // ---- Premiums -----------------------------------------------------------
  // Each premium is an absolute rupee rate: the employee's negotiated figure
  // when set, otherwise the site default.
  /*
   * Monthly staff take an overtime rate derived from their own salary — a
   * calendar day divided by eight. Hourly staff keep the negotiated flat rate,
   * since they have no monthly figure to derive one from.
   */
  const otRate = isMonthly
    ? (employee.otHourlyRate ?? overtimeRate(employee.monthlySalary, daysInMonth))
    : (employee.otHourlyRate ?? rule.otHourlyRate);
  const weekendRate = employee.weekendHourlyRate ?? rule.weekendHourlyRate;
  const holidayRate = employee.holidayHourlyRate ?? rule.holidayHourlyRate;

  /*
   * Sunday hours sit in the overtime bucket, but they are priced on their own
   * line: a Sunday's duty hours count double (a full duty Sunday is two days'
   * pay) and only the hours past the duty are paid at the overtime rate. See
   * `sundayPay`. `otPay` is weekday overtime plus Sunday, as it always was.
   */
  const dutyHourly = isMonthly ? (dutyHours > 0 ? perDay / dutyHours : 0) : employee.hourlyRate;
  const sunday = sundayPayOf(days, rule, dutyHours, terms, { dutyHourly, overtime: otRate });
  const sundayPay = sunday.amount;
  const weekdayOtHours = roundMoney(hours.overtime - sunday.hours);
  const weekdayOtPay = roundMoney(weekdayOtHours * otRate);
  const otPay = roundMoney(weekdayOtPay + sundayPay);

  if (weekdayOtPay > 0) {
    lines.push({
      code: "OT",
      label: "Overtime",
      kind: "earning",
      hours: weekdayOtHours,
      rate: otRate,
      amount: weekdayOtPay,
    });
  }
  if (sundayPay > 0) {
    lines.push({
      code: "SUNDAY",
      label: sundayLineLabel(sunday),
      sunday: {
        dutyHours: sunday.dutyHours,
        overtimeHours: sunday.overtimeHours,
        normalAmount: sunday.normalAmount,
        overtimeAmount: sunday.overtimeAmount,
      },
      kind: "earning",
      hours: sunday.hours,
      days: sunday.days,
      amount: sundayPay,
    });
  }

  const { weekendPay, holidayPay } = premiumPay(days, rule, weekendRate, holidayRate);
  const daysWith = (bucket: "weekend" | "holiday") =>
    days.filter((d) => splitDayHours(d, rule, dutyHours, terms)[bucket] > 0).length;
  if (weekendPay > 0) {
    lines.push({
      code: "WEEKEND",
      label: "Weekend / off-day shift",
      kind: "earning",
      hours: hours.weekend,
      days: daysWith("weekend"),
      rate: weekendRate,
      amount: weekendPay,
    });
  }
  if (holidayPay > 0) {
    lines.push({
      code: "HOLIDAY",
      label: "Holiday shift",
      kind: "earning",
      hours: hours.holiday,
      days: daysWith("holiday"),
      rate: holidayRate,
      amount: holidayPay,
    });
  }

  // ---- Late arrivals ------------------------------------------------------
  // Based on the contracted day, not on what they actually earned, so a
  // worker cannot shrink the penalty by also working less.
  const dayRate = isMonthly ? perDay : roundMoney(employee.hourlyRate * rule.standardHoursPerDay);

  /*
   * Someone with no fixed in or out time cannot be late, whatever minutes an
   * older attendance row still carries from before they were made flexible.
   */
  const late = employee.flexibleHours
    ? { lines: [], total: 0, daysLate: 0 }
    : calculateLatePenalties(days, latePenaltyTiers, dayRate, employee.monthlySalary, dutyHours);
  lines.push(...late.lines);

  // ---- Components ---------------------------------------------------------
  const earningsBase = basePay;
  const preComponentGross = roundMoney(basePay + otPay + weekendPay + holidayPay);

  const evaluated = applyComponents(components, employee.payClass, earningsBase, preComponentGross);

  const gross = roundMoney(preComponentGross + evaluated.earnings);

  // Absence proration is already reflected in basePay; that line is
  // informational, so it must not be double-counted here. Late penalties are
  // real deductions and do count.
  const rawDeductions = roundMoney(evaluated.deductions + late.total);
  const rawTax = evaluated.tax;

  /*
   * Nothing can be taken from pay that was never earned.
   *
   * A worker with no hours still attracts fixed statutory deductions, which
   * would otherwise produce a negative payslip — the system asking a worker to
   * pay the factory. Withholding is capped at gross, tax first (there is no
   * income to tax), then the deductions. Whatever could not be collected is
   * reported rather than silently discarded, so it can be carried or waived
   * as a deliberate decision.
   */
  let tax = rawTax;
  let deductions = rawDeductions;
  let over = roundMoney(rawDeductions + rawTax - gross);

  if (over > 0) {
    const taxRelief = Math.min(tax, over);
    tax = roundMoney(tax - taxRelief);
    over = roundMoney(over - taxRelief);

    if (over > 0) deductions = roundMoney(Math.max(0, deductions - over));
  }

  /*
   * Only deductions count as uncollected. Tax that gave way is waived, not
   * owed: counting it here made the loan ledger believe a shortfall that never
   * hit the installment, so the payslip took the full loan and the books
   * recorded less than was taken.
   */
  const uncollected = roundMoney(rawDeductions - deductions);
  if (uncollected > 0) {
    lines.push({
      code: "UNCOLLECTED",
      label: "Deductions not taken — earnings too low to cover them",
      kind: "deduction",
      amount: 0,
    });
  }

  const net = roundMoney(gross - deductions - tax);

  lines.push(...evaluated.lines);

  return {
    employeeId: employee.id,
    payClass: employee.payClass,
    baseRate: hourlyRate,

    hours,
    daysPresent: counts.present,
    daysAbsent: counts.absent,
    daysLeave: counts.leave,
    // Days of salary earned: worked days, and days off paid as days.
    workingDays: workingDays + paidOff,
    dailyRate: perDay,

    basePay,
    otPay,
    weekendPay,
    holidayPay,
    allowances: evaluated.earnings,

    latePenalty: late.total,
    daysLate: late.daysLate,
    uncollectedDeductions: uncollected,

    flaggedHours,
    flaggedDays,

    gross,
    deductions,
    tax,
    net,

    lines,
  };
}

export interface PayrollRunTotals {
  headcount: number;
  gross: number;
  deductions: number;
  tax: number;
  net: number;
}

/** Rolls individual results up into the totals shown on the C-level panels. */
export function summarisePayroll(results: readonly PayrollResult[]): PayrollRunTotals {
  return results.reduce<PayrollRunTotals>(
    (total, r) => ({
      headcount: total.headcount + 1,
      gross: roundMoney(total.gross + r.gross),
      deductions: roundMoney(total.deductions + r.deductions),
      tax: roundMoney(total.tax + r.tax),
      net: roundMoney(total.net + r.net),
    }),
    { headcount: 0, gross: 0, deductions: 0, tax: 0, net: 0 },
  );
}
