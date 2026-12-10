import { calculatePayroll } from "./engine";
import { accumulateHours, roundMoney, round2, sundayWork } from "./hours";
import type { AttendanceDay, Employee, LatePenaltyTier, PayRule } from "./types";

/**
 * What somebody's attendance is worth, for the attendance screens.
 *
 * This asks the payroll engine rather than pricing days a second time. The
 * screens used to do their own arithmetic and paid a short day in full to
 * somebody with no fixed hours, so their totals disagreed with the pay run
 * printed underneath them. Allowances, advances and loans are not attendance
 * and are left to the run.
 */
export interface AttendancePay {
  /** Base pay, including a marked second duty. */
  dayPay: number;
  overtimePay: number;
  /** Sunday, holiday and off-day work, and off Sundays paid x 1 at home. */
  offPay: number;
  /** Off days paid as one day without the double: "Sunday x 1". */
  paidOff: { days: number; amount: number; label: string };
  lateDeduction: number;
  total: number;
  /** Days of salary behind `dayPay`: a short day with no fixed hours is a part. */
  paidDays: number;
  dutyHours: number;
  /** Weekday overtime hours. */
  overtimeHours: number;
  offHours: number;
  sundayDays: number;
  /** The doubled part of the Sunday line, as the payslip carries it. */
  sunday: {
    dutyHours: number;
    overtimeHours: number;
    normalAmount: number;
    overtimeAmount: number;
  };
  /** A fixed salary is paid for the period, so no single date carries it. */
  fixed: boolean;
}

const NO_SUNDAY = { dutyHours: 0, overtimeHours: 0, normalAmount: 0, overtimeAmount: 0 };
const NO_PAID_OFF = { days: 0, amount: 0, label: "" };

export function attendancePay(input: {
  employee: Employee;
  days: readonly AttendanceDay[];
  rule: PayRule;
  tiers: readonly LatePenaltyTier[];
  daysInMonth: number;
  employedDays?: number;
  /** Calendar off dates, so an off day spent at home is still paid. */
  offDates?: readonly string[];
}): AttendancePay {
  const { employee, days, rule, tiers, daysInMonth, employedDays, offDates } = input;
  const dutyHours = employee.dutyHours ?? rule.standardHoursPerDay;
  const terms = {
    overtimeEligible: employee.overtimeEligible ?? true,
    sundayPolicy: employee.sundayPolicy ?? ("off" as const),
    paidOffDays: employee.paidOffDays ?? false,
  };
  const hours = accumulateHours(days, rule, dutyHours, terms);
  const sunday = sundayWork(days, rule, dutyHours, terms);
  const worked = {
    dutyHours: hours.regular,
    overtimeHours: round2(hours.overtime - sunday.hours),
    offHours: round2(sunday.hours + hours.weekend + hours.holiday),
    sundayDays: sunday.days,
    fixed: employee.payClass === "monthly" && !employee.requiresAttendance,
  };

  // A contract firm is billed once and an exempt person is not on payroll.
  if (employee.workerType === "contractor" || employee.payrollExempt) {
    return {
      ...worked,
      dayPay: 0,
      overtimePay: 0,
      offPay: 0,
      paidOff: NO_PAID_OFF,
      lateDeduction: 0,
      total: 0,
      paidDays: 0,
      sunday: NO_SUNDAY,
    };
  }

  const result = calculatePayroll({
    employee,
    days,
    rule,
    latePenaltyTiers: tiers,
    daysInMonth,
    ...(employedDays === undefined ? {} : { employedDays }),
    ...(offDates === undefined ? {} : { offDates }),
  });
  const line = (code: string) => result.lines.find((l) => l.code === code)?.amount ?? 0;
  const paidOffLine = result.lines.find((l) => l.code === "PAID_OFF");
  const paidOff = paidOffLine
    ? { days: paidOffLine.days ?? 0, amount: paidOffLine.amount, label: paidOffLine.label }
    : NO_PAID_OFF;
  // Base pay carries the paid days off; the screens show them with Sundays.
  const dayPay = roundMoney(result.basePay - paidOff.amount);
  const overtimePay = line("OT");
  const offPay = roundMoney(
    line("SUNDAY") + result.weekendPay + result.holidayPay + paidOff.amount,
  );

  return {
    ...worked,
    dayPay,
    overtimePay,
    offPay,
    paidOff,
    lateDeduction: result.latePenalty,
    total: roundMoney(Math.max(0, dayPay + overtimePay + offPay - result.latePenalty)),
    sunday: result.lines.find((l) => l.code === "SUNDAY")?.sunday ?? NO_SUNDAY,
    paidDays: result.dailyRate > 0 ? round2(dayPay / result.dailyRate + paidOff.days) : 0,
  };
}
