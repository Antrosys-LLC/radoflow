import { employedDaysInMonth } from "./employment";
import { calculatePayroll, summarisePayroll } from "./engine";
import {
  collectedLoanDeductions,
  ledgerFor,
  loanStatusChanges,
  monthOf,
  type AdjustmentRow,
  type LoanRow,
  type RecoveryRow,
} from "./ledger";
import { daysBetween, daysInMonthOf, isDoubleDutyNote, roundMoney } from "./hours";
import { toEmployee, toLateTier, toPayComponent, toPayRule } from "./mappers";
import { readOffDates, withinEmployment } from "./off-dates";
import type { AttendanceDay, DayType, PayComponent, PayrollResult } from "./types";
import { PAGE_SIZE, selectAllInBatches } from "@/lib/supabase/in-batches";
import { isSchemaOutOfDate } from "@/lib/supabase/schema-error";
import { createServiceClient } from "@/lib/supabase/service";

/**
 * Turns a pay period into per-employee results.
 *
 * Reads the real attendance the terminals produced, feeds it through the pure
 * engine, and writes the outcome back. Deliberately recomputes from source
 * every time rather than adjusting stored figures, so re-running after a rate
 * change or a corrected punch always lands on the same answer.
 *
 * Runs with the service key: a payroll run covers people the operator may not
 * individually be allowed to read, and the caller's permission to run it has
 * already been checked at the action boundary.
 */

export interface RunSummary {
  periodId: string;
  headcount: number;
  gross: number;
  deductions: number;
  tax: number;
  net: number;
  skipped: { name: string; reason: string }[];
  /**
   * People with at least one date the overtime ceiling dropped hours on —
   * most commonly a double-duty day. Nothing about their pay is wrong; it
   * means a human should check the listed dates before approving this run.
   */
  flagged: { name: string; hours: number; dates: string[] }[];
  /**
   * People whose payslip was already approved or paid, left exactly as it was:
   * not repriced, not set back to review, their loan installments untouched.
   */
  kept: { name: string; status: string }[];
}

/** The columns the attendance read asks for, as they come back. */
interface AttendanceRow {
  profile_id: string | null;
  work_date: string;
  day_type: string | null;
  status: string | null;
  regular_hours: number | string | null;
  minutes_late: number | null;
  hours_are_final: boolean | null;
  note: string | null;
}

/** One person's own allowance or deduction line. */
interface PersonalComponentRow {
  profile_id: string;
  code: string;
  label: string;
  kind: PayComponent["kind"];
  amount: number | string;
  effective_from: string;
  effective_to: string | null;
}

interface PeriodRow {
  id: string;
  site_id: string;
  period_start: string;
  period_end: string;
  status: string;
  locked: boolean;
}

export async function runPayrollForPeriod(periodId: string): Promise<RunSummary> {
  const supabase = createServiceClient();

  const { data: period, error: periodError } = await supabase
    .from("payroll_periods")
    .select("id, site_id, period_start, period_end, status, locked")
    .eq("id", periodId)
    .single<PeriodRow>();

  if (periodError || !period) throw new Error("Pay period not found.");
  if (period.locked) throw new Error("This period is locked and cannot be recalculated.");

  /*
   * One page of the people this run covers. A reply stops silently at a
   * thousand rows, and everyone past the cut would simply not be paid, so the
   * caller keeps asking until a page comes back short.
   */
  const staffPage = (from: number) =>
    supabase
      .from("profiles")
      .select(
        "id, status, left_on, employee_code, full_name, pay_class, requires_attendance, monthly_salary, hourly_rate, ot_hourly_rate, weekend_hourly_rate, holiday_hourly_rate, department_id, site_id, shift_id, worker_type, payroll_exempt, duty_hours, sunday_policy, overtime_eligible, flexible_hours, paid_off_days",
      )
      .eq("site_id", period.site_id)
      /*
       * Somebody who resigned inside this period is still owed the days they
       * worked before leaving. Active people only would drop them from the run
       * the moment they were marked terminated, and a man who left on the 16th
       * would be paid nothing for the 1st to the 15th.
       */
      .or(`status.eq.active,and(status.eq.terminated,left_on.gte.${period.period_start})`)
      .order("id")
      .range(from, from + PAGE_SIZE - 1);

  const [
    { data: firstStaffPage, error: staffError },
    { data: rules },
    { data: components },
    { data: lateRules },
    { data: contractDepartments },
  ] = await Promise.all([
    staffPage(0),
    supabase
      .from("pay_rules")
      .select("*")
      .eq("site_id", period.site_id)
      .lte("effective_from", period.period_end)
      .order("effective_from", { ascending: false })
      .limit(1),
    supabase
      .from("pay_components")
      .select("*")
      .eq("site_id", period.site_id)
      .eq("is_active", true)
      .lte("effective_from", period.period_end)
      .order("sort_order"),
    supabase
      .from("late_penalty_rules")
      .select("*")
      // findTier() breaks a tie between two equal-width bands (both
      // open-ended, e.g. a percentage "beyond 2 hours" tier and an
      // open-ended per-minute tier) by array order. Without an explicit
      // order, Postgres is free to return rows in any order it likes, so the
      // same lateness could be charged two different ways on two different
      // runs. from_minutes then id makes the order — and therefore which
      // tier wins a tie — reproducible.
      .eq("site_id", period.site_id)
      .eq("is_active", true)
      .order("from_minutes", { ascending: true })
      .order("id", { ascending: true }),
    supabase
      .from("departments")
      .select("id, name, contract_amount")
      .eq("site_id", period.site_id)
      .eq("default_worker_type", "contractor")
      .eq("is_active", true),
  ]);

  if (staffError) throw new Error(`Could not read the factory's staff: ${staffError.message}`);

  const staff = [...(firstStaffPage ?? [])];
  for (let last = staff.length, from = PAGE_SIZE; last === PAGE_SIZE; from += PAGE_SIZE) {
    const { data, error } = await staffPage(from);
    if (error) throw new Error(`Could not read the factory's staff: ${error.message}`);
    staff.push(...(data ?? []));
    last = data?.length ?? 0;
  }

  if (staff.length === 0) {
    throw new Error("No active employees at this factory.");
  }

  const rule = toPayRule(rules?.[0]);
  const siteComponents = (components ?? []).map(toPayComponent);
  const tiers = (lateRules ?? []).map(toLateTier);

  /*
   * The period's attendance, in one pass — batched by id and paged.
   *
   * This was a single `.in()` over every profile at the site, and it was
   * wrong twice over on a factory this size. Four hundred UUIDs build a
   * request URI of tens of kilobytes, which PostgREST rejects; and a reply is
   * capped at a thousand rows without saying so, which four hundred people
   * over a month passes on the third day. Both failures look identical from
   * here — fewer rows than there are — and the engine reads a person with no
   * rows as a person who never came to work, so the quiet version of this bug
   * pays somebody nothing for a month they worked.
   *
   * `selectAllInBatches` throws rather than returning a short answer, and the
   * order is explicit because paging without one may repeat a row on two pages
   * and drop another entirely.
   */
  const attendance = await selectAllInBatches<AttendanceRow>(
    staff.map((s) => s.id),
    (ids, first, last) =>
      supabase
        .from("attendance_days")
        .select(
          "profile_id, work_date, day_type, status, regular_hours, minutes_late, hours_are_final, note",
        )
        .gte("work_date", period.period_start)
        .lte("work_date", period.period_end)
        .in("profile_id", ids)
        .order("profile_id")
        .order("work_date")
        .range(first, last),
    `Could not read attendance for ${period.period_start} to ${period.period_end}`,
  );

  const daysByProfile = new Map<string, AttendanceDay[]>();
  for (const row of attendance) {
    if (!row.profile_id) continue;
    const list = daysByProfile.get(row.profile_id) ?? [];
    list.push({
      workDate: row.work_date,
      dayType: (row.day_type ?? "workday") as DayType,
      hoursWorked: Number(row.regular_hours ?? 0),
      status: (row.status ?? "pending") as AttendanceDay["status"],
      minutesLate: row.minutes_late ?? 0,
      hoursAreFinal: row.hours_are_final ?? false,
      doubleDuty: isDoubleDutyNote(row.note),
    });
    daysByProfile.set(row.profile_id, list);
  }

  // Per-person allowances and deductions on top of the site-wide set. Batched
  // for the same reason as the attendance above: one `.in()` over the whole
  // factory is a URI the server refuses, and a refused read here silently
  // strips somebody's allowance off their payslip.
  const personalComponents = await selectAllInBatches<PersonalComponentRow>(
    staff.map((s) => s.id),
    (ids, first, last) =>
      supabase
        .from("profile_pay_components")
        .select("*")
        .in("profile_id", ids)
        .lte("effective_from", period.period_end)
        .order("profile_id")
        .order("code")
        .range(first, last),
    "Could not read per-person pay components",
  );

  const extrasByProfile = new Map<string, PayComponent[]>();
  for (const row of personalComponents) {
    if (row.effective_to && row.effective_to < period.period_start) continue;
    const list = extrasByProfile.get(row.profile_id) ?? [];
    list.push({
      code: row.code,
      label: row.label,
      kind: row.kind,
      calc: "fixed",
      amount: Number(row.amount),
      percent: 0,
      sortOrder: 500,
    });
    extrasByProfile.set(row.profile_id, list);
  }

  /*
   * The salary ledger for the period's month: advances, suit and other
   * deductions, allowances, and each active loan's installment. They become
   * payslip components, so the engine applies them like any other line and
   * the register can read its ADVANCE, LOAN and SUITE columns back out by code.
   */
  const month = monthOf(period.period_start);
  const ledger = await loadLedger(
    supabase,
    staff.map((s) => s.id),
    month,
  );
  const recoveryRows: RecoveryInsert[] = [];

  const results: PayrollResult[] = [];
  const skipped: RunSummary["skipped"] = [];
  const flagged: RunSummary["flagged"] = [];
  const rows = [];
  /*
   * Profiles this run excludes outright — a contract firm's people (billed
   * once, below, not per person) and anyone flagged payroll_exempt. Collected
   * from the exact same condition the loop below skips on, so the delete
   * further down can never drift out of sync with what the loop actually did.
   */
  const excludedIds: string[] = [];

  /*
   * The divisor behind every daily rate in this run.
   *
   * Taken from the period rather than from anyone's attendance, so a person
   * who never clocked in is still priced against the right month — and so the
   * whole run shares one divisor rather than deriving it person by person.
   */
  const daysInMonth = daysInMonthOf(period.period_start);
  const periodDays = daysBetween(period.period_start, period.period_end);

  /*
   * When each fixed-salary joiner's pay starts. Read on its own and fail-soft:
   * a database that has not had the migration yet has no such column, and a run
   * that cannot read it should still run, paying everybody the whole month.
   */
  const salaryFrom = new Map<string, string>();
  {
    // Only a missing column is forgiven. Any other failure used to read as
    // "nobody has a joining date" and paid every joiner a whole month.
    const probe = await supabase.from("profiles").select("salary_from").limit(1);
    if (probe.error && !isSchemaOutOfDate(probe.error)) {
      throw new Error(`Could not read joining dates: ${probe.error.message}`);
    }
    if (!probe.error) {
      const from = await selectAllInBatches<{ id: string; salary_from: string }>(
        staff.map((s) => s.id),
        (ids, first, last) =>
          supabase
            .from("profiles")
            .select("id, salary_from")
            .in("id", ids)
            .not("salary_from", "is", null)
            .order("id")
            .range(first, last) as never,
        "Could not read joining dates",
      );
      for (const row of from) salaryFrom.set(row.id, row.salary_from);
    }
  }
  const monthStart = `${period.period_start.slice(0, 7)}-01`;

  /*
   * Payslips somebody has already approved or paid are a decision, not a draft.
   * A re-run leaves them exactly as they stand — figures, status, note and
   * loan installments — and counts their stored totals in the period's. Before
   * this, a re-run set every payslip back to review and repriced it, so an
   * approval quietly disappeared the next time anyone pressed Calculate.
   */
  const settledItems = await selectAllInBatches<{
    profile_id: string;
    status: string;
    paid_at: string | null;
    gross: number | string;
    deductions: number | string;
    tax: number | string;
    net: number | string;
  }>(
    staff.map((s) => s.id),
    (ids, first, last) =>
      supabase
        .from("payroll_items")
        .select("profile_id, status, paid_at, gross, deductions, tax, net")
        .eq("period_id", period.id)
        .in("profile_id", ids)
        .or("status.in.(approved,paid),paid_at.not.is.null")
        .order("profile_id")
        .range(first, last),
    "Could not read the payslips already approved",
  );
  const settled = new Map(settledItems.map((item) => [item.profile_id, item]));
  const kept: RunSummary["kept"] = [];
  const keptTotals = { headcount: 0, gross: 0, deductions: 0, tax: 0, net: 0 };

  // The off days of everybody paid for them, including the ones they stayed home.
  const offDates = await readOffDates(supabase, staff, period.period_start, period.period_end);

  for (const person of staff) {
    /*
     * A contract firm is billed once, below. An exempt person draws nothing
     * here at all. Neither is "skipped" in the sense the summary means — that
     * list is for people who should have been paid and could not be — so
     * neither is reported there.
     */
    const settledItem = settled.get(person.id);
    if (settledItem) {
      kept.push({ name: person.full_name, status: settledItem.paid_at ? "paid" : settledItem.status });
      keptTotals.headcount += 1;
      keptTotals.gross = roundMoney(keptTotals.gross + Number(settledItem.gross));
      keptTotals.deductions = roundMoney(keptTotals.deductions + Number(settledItem.deductions));
      keptTotals.tax = roundMoney(keptTotals.tax + Number(settledItem.tax));
      keptTotals.net = roundMoney(keptTotals.net + Number(settledItem.net));
      continue;
    }

    if (person.worker_type === "contractor" || person.payroll_exempt) {
      excludedIds.push(person.id);
      continue;
    }

    const employee = toEmployee(person);
    const days = daysByProfile.get(person.id) ?? [];

    // An hourly worker with no punches earns nothing — flag it rather than
    // silently writing a zero line that looks like a completed calculation.
    if (employee.requiresAttendance && days.length === 0) {
      // A leaver who never came in this period has nothing to flag.
      if (person.status === "active") {
        skipped.push({ name: employee.fullName, reason: "No attendance recorded in this period" });
      }
      continue;
    }

    const personLedger = ledgerFor(
      person.id,
      month,
      ledger.adjustments,
      ledger.loans,
      ledger.recoveries,
    );

    const result = calculatePayroll({
      employee,
      rule,
      days,
      components: [
        ...siteComponents,
        ...(extrasByProfile.get(person.id) ?? []),
        ...personLedger.components,
      ],
      latePenaltyTiers: tiers,
      daysInMonth,
      periodDays,
      employedDays: employedDaysInMonth(
        monthStart,
        daysInMonth,
        salaryFrom.get(person.id),
        (person as unknown as { left_on?: string | null }).left_on,
      ),
      offDates: withinEmployment(
        offDates.get(person.id) ?? [],
        salaryFrom.get(person.id),
        (person as unknown as { left_on?: string | null }).left_on,
      ),
    });

    results.push(result);

    // What each loan actually got, after any month too short to cover it.
    for (const line of collectedLoanDeductions(
      personLedger.loanDeductions,
      result.uncollectedDeductions,
    )) {
      recoveryRows.push({
        loan_id: line.loanId,
        period_id: period.id,
        month,
        amount: line.amount,
        source: "payroll",
      });
    }

    if (result.flaggedHours > 0) {
      flagged.push({
        name: employee.fullName,
        hours: result.flaggedHours,
        dates: result.flaggedDays.map((d) => d.workDate),
      });
    }

    rows.push({
      period_id: period.id,
      profile_id: person.id,
      pay_class: employee.payClass,
      monthly_salary: employee.monthlySalary,
      working_days: result.workingDays,
      base_rate: result.baseRate,
      regular_hours: result.hours.regular,
      ot_hours: result.hours.overtime,
      weekend_hours: result.hours.weekend,
      holiday_hours: result.hours.holiday,
      days_present: result.daysPresent,
      days_absent: result.daysAbsent,
      days_leave: result.daysLeave,
      base_pay: result.basePay,
      ot_pay: result.otPay,
      weekend_pay: result.weekendPay,
      holiday_pay: result.holidayPay,
      allowances: result.allowances,
      gross: result.gross,
      deductions: result.deductions,
      tax: result.tax,
      net: result.net,
      breakdown: JSON.parse(JSON.stringify(result.lines)),
      flagged_hours: result.flaggedHours,
      flagged_days: JSON.parse(JSON.stringify(result.flaggedDays)),
      status: "review" as const,
    });
  }

  /*
   * The firm, not its people.
   *
   * Headcount is recorded because it is what the office checks the invoice
   * against — the amount is agreed regardless of how many people turned up.
   */
  const contractRows = [];
  let contractTotal = 0;
  let contractHeadcount = 0;
  /*
   * worker_type is a per-person field, freely editable outside of any
   * contract department, so a contractor's department is not necessarily one
   * of contractDepartments at all. Tracking who this loop actually accounted
   * for — billed or explicitly reported as zero-amount — is what lets the
   * pass below catch the ones it never touched.
   */
  const coveredContractorIds = new Set<string>();

  for (const dept of contractDepartments ?? []) {
    const people = staff.filter(
      (s) => s.department_id === dept.id && s.worker_type === "contractor",
    );
    for (const person of people) coveredContractorIds.add(person.id);
    const amount = Number(dept.contract_amount ?? 0);

    if (amount <= 0) {
      /*
       * Left at zero this firm would cost nothing and its people would produce
       * no lines — the run would simply pass over them in silence. Say so.
       */
      if (people.length > 0) {
        skipped.push({
          name: dept.name,
          reason: `${people.length} contract worker${people.length === 1 ? "" : "s"}, no contract amount set`,
        });
      }
      continue;
    }

    contractTotal = roundMoney(contractTotal + amount);
    contractHeadcount += people.length;

    contractRows.push({
      period_id: period.id,
      department_id: dept.id,
      amount,
      headcount: people.length,
      note: null,
      computed_at: new Date().toISOString(),
    });
  }

  /*
   * A contractor whose department was never a contract department at all —
   * worker_type is editable per person, independent of the department they
   * sit in — is covered by no firm's line and was never `continue`d into
   * `skipped` either, since the main loop treats every contractor as billed
   * elsewhere. Left unreported, they are paid nothing and nobody is told.
   */
  for (const person of staff) {
    if (person.worker_type !== "contractor" || coveredContractorIds.has(person.id)) continue;
    skipped.push({
      name: person.full_name,
      reason: "Marked as a contractor, but their department has no contract amount set",
    });
  }

  /*
   * Deletes rows for exactly the excluded set built above — never the merely
   * absent, whose existing rows (if any) are left untouched. Without this, a
   * person moved to contractor or flagged payroll_exempt after already having
   * a payable row keeps that stale row forever: the period's totals drop, but
   * the row still renders on the payroll screen and is still payable via
   * markItemPaid.
   */
  if (excludedIds.length > 0) {
    const { error: excludedDeleteError } = await supabase
      .from("payroll_items")
      .delete()
      .eq("period_id", period.id)
      .in("profile_id", excludedIds);
    if (excludedDeleteError) {
      throw new Error(`Could not clear excluded payroll lines: ${excludedDeleteError.message}`);
    }
  }

  if (rows.length > 0) {
    let { error } = await supabase
      .from("payroll_items")
      .upsert(rows, { onConflict: "period_id,profile_id" });

    /*
     * The salary and working-day columns arrive with a migration. A database
     * without them still gets its pay run; the register falls back to the
     * profile's salary and the days present.
     */
    if (error && isSchemaOutOfDate(error)) {
      const trimmed = rows.map((row) => {
        const copy: Record<string, unknown> = { ...row };
        delete copy["monthly_salary"];
        delete copy["working_days"];
        return copy;
      });
      ({ error } = await supabase
        .from("payroll_items")
        .upsert(trimmed as never, { onConflict: "period_id,profile_id" }));
    }

    if (error) throw new Error(`Could not save payroll lines: ${error.message}`);
  }

  /*
   * One payroll line per loan per month, replaced on a re-run, so running a
   * month twice never takes the same installment twice.
   */
  if (recoveryRows.length > 0) {
    const { error: recoveryError } = await supabase
      .from("loan_recoveries")
      .upsert(recoveryRows, { onConflict: "loan_id,month,source" });
    if (recoveryError) {
      throw new Error(`Could not record loan installments: ${recoveryError.message}`);
    }
    await settleLoans(supabase, ledger, recoveryRows);
  }

  if (contractRows.length > 0) {
    const { error } = await supabase
      .from("payroll_contract_items")
      .upsert(contractRows, { onConflict: "period_id,department_id" });
    if (error) throw new Error(`Could not save contract lines: ${error.message}`);
  }

  const calculated = summarisePayroll(results);
  const totals = {
    headcount: calculated.headcount + keptTotals.headcount,
    gross: roundMoney(calculated.gross + keptTotals.gross),
    deductions: roundMoney(calculated.deductions + keptTotals.deductions),
    tax: roundMoney(calculated.tax + keptTotals.tax),
    net: roundMoney(calculated.net + keptTotals.net),
  };

  await supabase
    .from("payroll_periods")
    .update({
      status: "review",
      headcount: totals.headcount + contractHeadcount,
      total_gross: roundMoney(totals.gross + contractTotal),
      total_deductions: totals.deductions,
      total_tax: totals.tax,
      total_net: roundMoney(totals.net + contractTotal),
      calculated_at: new Date().toISOString(),
    })
    .eq("id", period.id);

  // A contract amount attracts no deduction and no tax: it is a payment to a
  // firm, not a wage with statutory withholding.
  return {
    periodId: period.id,
    headcount: totals.headcount + contractHeadcount,
    gross: roundMoney(totals.gross + contractTotal),
    deductions: totals.deductions,
    tax: totals.tax,
    net: roundMoney(totals.net + contractTotal),
    skipped,
    flagged,
    kept,
  };
}

interface RecoveryInsert {
  loan_id: string;
  period_id: string;
  month: string;
  amount: number;
  source: string;
}

interface Ledger {
  adjustments: AdjustmentRow[];
  loans: LoanRow[];
  recoveries: RecoveryRow[];
}

/**
 * The month's ledger for everybody in the run.
 *
 * A database without the ledger tables pays exactly as it did before. One that
 * has them and cannot read them fails the run: paying people without their
 * advances and loan installments taken off is not a smaller version of the
 * right answer.
 */
async function loadLedger(
  supabase: ReturnType<typeof createServiceClient>,
  profileIds: string[],
  month: string,
): Promise<Ledger> {
  const probe = await supabase.from("salary_adjustments").select("id").limit(1);
  if (probe.error && isSchemaOutOfDate(probe.error)) {
    return { adjustments: [], loans: [], recoveries: [] };
  }

  const adjustments = await selectAllInBatches<AdjustmentRow>(
    profileIds,
    (ids, first, last) =>
      supabase
        .from("salary_adjustments")
        .select("profile_id, kind, amount, label, month")
        .eq("month", month)
        .in("profile_id", ids)
        .order("profile_id")
        .order("created_at")
        .range(first, last),
    "Could not read the salary ledger",
  );

  const loans = await selectAllInBatches<LoanRow>(
    profileIds,
    (ids, first, last) =>
      supabase
        .from("employee_loans")
        .select("id, profile_id, principal, installment, installments, first_month, status")
        // Settled too: a loan this month's run finished is settled by the time
        // the month is run again, and still owes that run's last installment.
        .in("status", ["active", "settled"])
        .in("profile_id", ids)
        .order("profile_id")
        .order("id")
        .range(first, last),
    "Could not read loans",
  );

  const recoveries =
    loans.length === 0
      ? []
      : await selectAllInBatches<RecoveryRow>(
          loans.map((loan) => loan.id),
          (ids, first, last) =>
            supabase
              .from("loan_recoveries")
              .select("loan_id, month, amount, source")
              .in("loan_id", ids)
              .order("loan_id")
              .order("month")
              .range(first, last),
          "Could not read loan recoveries",
        );

  return { adjustments, loans, recoveries };
}

/** Marks every loan this run finished paying back as settled. */
async function settleLoans(
  supabase: ReturnType<typeof createServiceClient>,
  ledger: Ledger,
  written: readonly RecoveryInsert[],
) {
  const replaced = (row: RecoveryRow) =>
    written.some(
      (line) =>
        line.loan_id === row.loan_id && line.month === row.month && row.source === "payroll",
    );
  const all: RecoveryRow[] = [...ledger.recoveries.filter((row) => !replaced(row)), ...written];
  const { settle, reopen } = loanStatusChanges(
    ledger.loans,
    all,
    new Set(written.map((line) => line.loan_id)),
  );

  if (settle.length > 0) {
    const { error } = await supabase
      .from("employee_loans")
      .update({ status: "settled" })
      .in("id", settle);
    if (error) throw new Error(`Could not settle finished loans: ${error.message}`);
  }
  if (reopen.length > 0) {
    const { error } = await supabase
      .from("employee_loans")
      .update({ status: "active" })
      .in("id", reopen);
    if (error) throw new Error(`Could not reopen loans with a balance: ${error.message}`);
  }
}
