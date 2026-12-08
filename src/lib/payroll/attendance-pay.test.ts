import { describe, expect, it } from "vitest";

import { attendancePay } from "./attendance-pay";
import { DEFAULT_PAY_RULE, type AttendanceDay, type Employee } from "./types";

const employee = (over: Partial<Employee> = {}): Employee => ({
  id: "e",
  fullName: "Test",
  employeeCode: "1",
  payClass: "monthly",
  requiresAttendance: true,
  flexibleHours: true,
  monthlySalary: 40000,
  hourlyRate: 0,
  dutyHours: 12,
  ...over,
});

const day: AttendanceDay = {
  workDate: "2026-11-21",
  dayType: "workday",
  hoursWorked: 7.82,
  status: "present",
};

const pay = (over: Partial<Employee> = {}) =>
  attendancePay({
    employee: employee(over),
    days: [day],
    rule: DEFAULT_PAY_RULE,
    tiers: [],
    daysInMonth: 30,
  });

describe("what the attendance screens show", () => {
  it("pays a short day with no fixed hours in proportion, as the run does", () => {
    expect(pay().paidDays).toBeCloseTo(0.65, 2);
    expect(pay().total).toBeCloseTo(866.66, 1);
  });

  it("pays the whole day to somebody on a shift", () => {
    expect(pay({ flexibleHours: false }).total).toBeCloseTo(1333.33, 2);
  });

  it("marks a fixed salary as belonging to the period, not to a date", () => {
    const fixed = pay({ requiresAttendance: false });
    expect(fixed.fixed).toBe(true);
    expect(fixed.dayPay).toBe(40000);
  });

  it("prices nothing for a contract firm's person but still counts the hours", () => {
    const contractor = pay({ workerType: "contractor" });
    expect(contractor.total).toBe(0);
    expect(contractor.dutyHours).toBeGreaterThan(0);
  });
});
