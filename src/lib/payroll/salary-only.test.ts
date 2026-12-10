import { describe, expect, it } from "vitest";

import { calculatePayroll } from "./engine";
import { DEFAULT_PAY_RULE, type AttendanceDay, type Employee } from "./types";

const day = (workDate: string, over: Partial<AttendanceDay> = {}): AttendanceDay => ({
  workDate,
  dayType: "workday",
  hoursWorked: 12,
  status: "present",
  minutesLate: 45,
  ...over,
});

const fixed = (over: Partial<Employee> = {}): Employee => ({
  id: "imam",
  fullName: "IMAM MASJID",
  employeeCode: "NA-IMAMMASJID",
  payClass: "monthly",
  monthlySalary: 24200,
  hourlyRate: 0,
  dutyHours: 8,
  requiresAttendance: false,
  flexibleHours: true,
  overtimeEligible: false,
  ...over,
});

const worked = [
  day("2026-11-20"), // a long weekday
  day("2026-11-22", { dayType: "off" }), // a Sunday worked
  day("2026-11-23", { dayType: "holiday" }), // a holiday worked
];

const run = (emp: Employee) =>
  calculatePayroll({ employee: emp, rule: DEFAULT_PAY_RULE, days: worked, daysInMonth: 30 });

describe("a fixed salary with no overtime (the office's decision, 2026-12-10)", () => {
  it("is the month's salary and nothing calculated from attendance", () => {
    const result = run(fixed());
    expect(result.gross).toBe(24200);
    expect(result.otPay).toBe(0);
    expect(result.latePenalty).toBe(0);
    expect(result.lines.map((l) => l.code)).toEqual(["BASIC"]);
  });

  it("still counts the days they came in", () => {
    expect(run(fixed()).daysPresent).toBe(3);
  });

  it("keeps the extras for a fixed salary that earns overtime", () => {
    const result = run(fixed({ overtimeEligible: true }));
    expect(result.gross).toBeGreaterThan(24200);
    expect(result.lines.some((l) => l.code === "SUNDAY")).toBe(true);
  });
});
