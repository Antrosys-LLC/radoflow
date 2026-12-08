import { describe, expect, it } from "vitest";

import { calculatePayroll } from "./engine";
import { excessHours, isDoubleDutyNote, secondDutyHours, sundayPay } from "./hours";
import { DEFAULT_PAY_RULE, type AttendanceDay } from "./types";

const day = (workDate: string, over: Partial<AttendanceDay> = {}): AttendanceDay => ({
  workDate,
  dayType: "workday",
  hoursWorked: 24,
  status: "present",
  doubleDuty: true,
  ...over,
});

// 40,000 over November's 30 days, on a twelve-hour duty.
const perDay = 1333.33;
const rates = { dutyHourly: perDay / 12, overtime: 166.67 };

describe("a date marked as two duties", () => {
  it("reads the mark from the day's note", () => {
    expect(isDoubleDutyNote("month end marking [Double Duty]")).toBe(true);
    expect(isDoubleDutyNote("double shift")).toBe(false);
    expect(isDoubleDutyNote(null)).toBe(false);
  });

  it("pays the second duty of a working day, with no overtime", () => {
    const friday = day("2026-11-20");
    expect(secondDutyHours([friday], DEFAULT_PAY_RULE, 12)).toBe(12);
    expect(excessHours(friday, DEFAULT_PAY_RULE, 12)).toBe(0);
  });

  it("doubles both duties of a Sunday", () => {
    const sunday = day("2026-11-22", { dayType: "off" });
    const paid = sundayPay([sunday], DEFAULT_PAY_RULE, 12, {}, rates);
    expect(paid.dutyHours).toBe(24);
    expect(paid.overtimeHours).toBe(0);
    expect(paid.amount).toBeCloseTo(5333.32, 2);
    expect(secondDutyHours([sunday], DEFAULT_PAY_RULE, 12)).toBe(0);
  });

  it("leaves an unmarked long day as it was", () => {
    const unmarked = day("2026-11-20", { doubleDuty: false });
    expect(secondDutyHours([unmarked], DEFAULT_PAY_RULE, 12)).toBe(0);
    expect(excessHours(unmarked, DEFAULT_PAY_RULE, 12)).toBe(8);
  });

  it("puts the second duty on the payslip", () => {
    const result = calculatePayroll({
      employee: {
        id: "e",
        payClass: "monthly",
        monthlySalary: 40000,
        hourlyRate: 0,
        dutyHours: 12,
        requiresAttendance: true,
        flexibleHours: true,
      },
      days: [day("2026-11-20")],
      rule: DEFAULT_PAY_RULE,
      components: [],
      periodStart: "2026-11-01",
      periodEnd: "2026-11-30",
    } as unknown as Parameters<typeof calculatePayroll>[0]);
    expect(result.basePay).toBeCloseTo(perDay * 2, 1);
    expect(result.otPay).toBe(0);
    expect(result.lines.find((l) => l.code === "SECOND_DUTY")?.hours).toBe(12);
  });
});
