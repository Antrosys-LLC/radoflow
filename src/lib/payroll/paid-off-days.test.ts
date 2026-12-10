import { describe, expect, it } from "vitest";

import { calculatePayroll } from "./engine";
import { paidOffDates } from "./hours";
import { DEFAULT_PAY_RULE, type AttendanceDay, type Employee } from "./types";

const day = (workDate: string, over: Partial<AttendanceDay> = {}): AttendanceDay => ({
  workDate,
  dayType: "workday",
  hoursWorked: 8,
  status: "present",
  ...over,
});

// 30,000 over November's 30 days: 1,000 a day, 125 a duty hour.
const employee = (over: Partial<Employee> = {}): Employee => ({
  id: "e",
  fullName: "M NADEEM",
  employeeCode: "RD-0008",
  payClass: "monthly",
  monthlySalary: 30000,
  hourlyRate: 0,
  dutyHours: 8,
  requiresAttendance: true,
  paidOffDays: true,
  ...over,
});

const run = (emp: Employee, days: AttendanceDay[], offDates?: string[]) =>
  calculatePayroll({
    employee: emp,
    rule: DEFAULT_PAY_RULE,
    days,
    daysInMonth: 30,
    ...(offDates ? { offDates } : {}),
  });

const line = (result: ReturnType<typeof run>, code: string) =>
  result.lines.find((l) => l.code === code);

describe("off days (the office's decision, 2026-12-10)", () => {
  it("pays one duty salary for an off day spent at home", () => {
    // Worked Friday 20th; Sunday 22nd off, no attendance row.
    const result = run(employee(), [day("2026-11-20")], ["2026-11-22"]);
    expect(line(result, "PAID_OFF")?.amount).toBe(1000);
    expect(result.basePay).toBe(2000);
    expect(result.workingDays).toBe(2);
  });

  it("pays double duty for working the off day, not three days", () => {
    const sunday = day("2026-11-22", { dayType: "off" });
    const result = run(employee(), [sunday], ["2026-11-22"]);
    expect(line(result, "SUNDAY")?.amount).toBe(2000);
    expect(line(result, "PAID_OFF")).toBeUndefined();
    expect(result.gross).toBe(2000);
  });

  it("pays a Saturday given off like a Sunday: double for working it", () => {
    const saturday = day("2026-11-21", { dayType: "off" });
    const result = run(employee({ paidOffDays: false }), [saturday]);
    expect(line(result, "SUNDAY")?.amount).toBe(2000);
    expect(result.weekendPay).toBe(0);
    expect(result.basePay).toBe(0);
  });

  it("never pays a short shift on a paid off day less than staying home", () => {
    // Two hours doubled is 500; the day at home would have been 1,000.
    const sunday = day("2026-11-22", { dayType: "off", hoursWorked: 2 });
    const result = run(employee(), [sunday], ["2026-11-22"]);
    expect(line(result, "SUNDAY")?.amount).toBe(500);
    expect(line(result, "PAID_OFF")?.amount).toBe(500);
    expect(result.gross).toBe(1000);
  });

  it("pays one ordinary day for a Sunday the company opened, and nothing if absent", () => {
    const opened = day("2026-11-22", { dayType: "workday" });
    expect(run(employee(), [opened]).basePay).toBe(1000);
    expect(line(run(employee(), [opened]), "SUNDAY")).toBeUndefined();
    const absent = day("2026-11-22", { dayType: "workday", hoursWorked: 0, status: "absent" });
    expect(run(employee(), [absent]).gross).toBe(0);
  });

  it("does not pay a fixed salary twice", () => {
    const result = run(employee({ requiresAttendance: false }), [], ["2026-11-22"]);
    expect(result.basePay).toBe(30000);
    expect(line(result, "PAID_OFF")).toBeUndefined();
  });

  it("pays everybody an off Sunday at home as Sunday x 1", () => {
    const result = run(employee({ paidOffDays: false }), [day("2026-11-20")], ["2026-11-22"]);
    expect(result.basePay).toBe(2000);
    expect(line(result, "PAID_OFF")?.label).toBe("Sunday x 1 (1 day)");
  });

  it("pays an unmarked person nothing for a Saturday given off and spent at home", () => {
    const result = run(employee({ paidOffDays: false }), [day("2026-11-20")], ["2026-11-21"]);
    expect(result.basePay).toBe(1000);
    expect(line(result, "PAID_OFF")).toBeUndefined();
  });

  it("names a marked person's mixed days off plainly", () => {
    const result = run(employee(), [], ["2026-11-21", "2026-11-22"]);
    expect(line(result, "PAID_OFF")?.label).toBe("Day off x 1 (2 days)");
  });

  it("lets a recorded day beat the calendar list", () => {
    const opened = day("2026-11-22", { dayType: "workday" });
    expect(paidOffDates([opened], ["2026-11-22", "2026-11-29"])).toEqual(["2026-11-29"]);
  });
});
