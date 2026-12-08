import { NextResponse, type NextRequest } from "next/server";

import { buildTablePdf } from "@/lib/export/pdf";
import {
  canteenDocument,
  canteenInvoiceDocument,
  livePayslipDocument,
  payslipFromRun,
  rangeLabel,
  registerDocument,
  registerFromItems,
  type Document,
} from "@/lib/export/route-documents";
import { buildWorkbook, type Sheet } from "@/lib/export/xlsx";
import { getSession } from "@/lib/auth/session";
import { authenticateBot, mayReceivePay, SENSITIVE_EXPORTS } from "@/lib/bot/auth";
import { estimateSalaries } from "@/lib/payroll/estimate";
import {
  countWorkingDays,
  isDoubleDutyDay,
  isDoubleDutyNote,
  splitDayHours,
} from "@/lib/payroll/hours";
import { sundayHoursText } from "@/lib/payroll/sunday-text";
import type { RegisterItem } from "@/lib/payroll/register";
import { DEFAULT_PAY_RULE, type AttendanceDay, type DayType } from "@/lib/payroll/types";
import {
  canteenCardDepartmentIds,
  withoutCanteenCards,
  withoutCardDepartments,
} from "@/lib/people/canteen-cards";
import { selectAllInBatches } from "@/lib/supabase/in-batches";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import {
  formatDate,
  formatDateTime,
  formatTime,
  pakistanDayStartUtc,
  todayInPakistan,
} from "@/lib/time";

/**
 * Downloads: the same figures the screens show, as a file.
 *
 * One route rather than four, because the four differ only in which query they
 * run — the permission check, the filename, the headers and the two writers are
 * identical, and duplicating them is how one of them ends up ungated.
 *
 * Every export recomputes from the payroll functions rather than reading stored
 * totals, so a downloaded file and the screen it came from cannot disagree.
 *
 * Every read over the factory is batched by id. These downloads once asked for
 * four hundred people's attendance in a single request, PostgREST refused the
 * request line, and the refusal came back as no rows — a register of zeros for
 * a month the whole floor worked.
 */

export const dynamic = "force-dynamic";

/** What each export needs before it will produce anything. */
const REQUIRED_PERMISSION = {
  people: "people.manage",
  pay: "rates.view",
  attendance: "attendance.view.all",
  // Every day's check-in and check-out, row by row, for a date range.
  "attendance-log": "attendance.view.all",
  payroll: "payroll.view",
  // A payslip is also allowed to its owner; that exception is handled below.
  payslip: "payroll.view",
  gate: "gate.view",
  canteen: "canteen.view",
  // What the canteen is owed for a day or a month.
  "canteen-invoice": "canteen.view",
  // The salary register of one saved pay run.
  register: "payroll.view",
} as const;

type Kind = keyof typeof REQUIRED_PERMISSION;

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** The longest range a check-in / check-out file will list day by day. */
const MAX_LOG_DAYS = 93;

const money = (value: number) => Math.round(value);
const hours = (value: number) => Math.round(value * 100) / 100;

/**
 * Every download that lists people reads the way the office works a
 * printed register — department by department, not one alphabetical list
 * with a department column buried in it. Sorts by department, then by
 * whatever order the caller already put people in within it (stable), and
 * opens each department with a heading row the PDF and XLSX writers both
 * already know how to draw.
 */
function groupedByDepartment<
  T,
  R extends (string | number)[] | { cells: (string | number)[]; tone?: "late" | "absent" },
>(items: T[], departmentOf: (item: T) => string, toRow: (item: T) => R): (R | { group: string })[] {
  const sorted = [...items].sort((a, b) =>
    (departmentOf(a) || "Unassigned").localeCompare(departmentOf(b) || "Unassigned"),
  );
  const rows: (R | { group: string })[] = [];
  let dept: string | null = null;
  for (let i = 0; i < sorted.length; i++) {
    const item = sorted[i]!;
    const d = departmentOf(item) || "Unassigned";
    if (d !== dept) {
      dept = d;
      let count = 0;
      for (let j = i; j < sorted.length && (departmentOf(sorted[j]!) || "Unassigned") === d; j++) {
        count++;
      }
      rows.push({ group: `${d}  ·  ${count} ${count === 1 ? "person" : "people"}` });
    }
    rows.push(toRow(item));
  }
  return rows;
}

/**
 * The same heading, but for a table already flattened to several rows per
 * person (a date range's worth of check-in/check-out lines) — grouping has
 * to watch for a change in `boundaryKey`, not re-sort, or a person's own
 * days would scatter across their own heading. Person-first logs key on the
 * department alone, since one person's dates are already kept together;
 * date-first logs key on date and department together, so the heading opens
 * again under each date.
 */
function withDepartmentHeadings<T, R>(
  rows: T[],
  boundaryKey: (row: T) => string,
  departmentOf: (row: T) => string,
  peopleByDepartment: Map<string, number>,
  toRow: (row: T) => R,
): (R | { group: string })[] {
  const out: (R | { group: string })[] = [];
  let lastKey: string | null = null;
  for (const row of rows) {
    const key = boundaryKey(row);
    if (key !== lastKey) {
      lastKey = key;
      const d = departmentOf(row) || "Unassigned";
      const count = peopleByDepartment.get(d) ?? 0;
      out.push({ group: `${d}  ·  ${count} ${count === 1 ? "person" : "people"}` });
    }
    out.push(toRow(row));
  }
  return out;
}

/** The day after `date`, as `YYYY-MM-DD`. Parsed as UTC, like the rest. */
function nextDay(date: string): string {
  const parsed = new Date(`${date}T00:00:00Z`);
  parsed.setUTCDate(parsed.getUTCDate() + 1);
  return parsed.toISOString().slice(0, 10);
}

function filename(kind: string, extension: string): string {
  return `radoflow-${kind}-${todayInPakistan()}.${extension}`;
}

/** A document the helpers built, or the reason they could not. */
function documentResponse(document: Document) {
  return document.ok
    ? fileResponse(document.body, document.name, document.type)
    : NextResponse.json({ error: document.error }, { status: document.status });
}

function fileResponse(body: Buffer, name: string, contentType: string) {
  return new NextResponse(new Uint8Array(body), {
    headers: {
      "content-type": contentType,
      "content-disposition": `attachment; filename="${name}"`,
      // A payslip must never be served from a shared cache.
      "cache-control": "no-store, private",
      "content-length": String(body.length),
    },
  });
}

interface DayRow {
  profile_id: string;
  work_date: string;
  regular_hours: number | string | null;
  day_type: string | null;
  status: string | null;
  minutes_late: number | null;
  is_late: boolean | null;
  hours_are_final: boolean | null;
  note?: string | null;
}

interface LogRow {
  profile_id: string;
  work_date: string;
  first_in: string | null;
  last_out: string | null;
  regular_hours: number | string | null;
  status: string | null;
  minutes_late: number | null;
  is_late: boolean | null;
  day_type: string | null;
  hours_are_final: boolean | null;
  note: string | null;
}

export async function GET(request: NextRequest, context: { params: Promise<{ kind: string }> }) {
  const { kind: rawKind } = await context.params;
  const kind = rawKind as Kind;

  if (!(kind in REQUIRED_PERMISSION)) {
    return NextResponse.json({ error: "Unknown export." }, { status: 404 });
  }

  /*
   * The WhatsApp bot asks for the same files, as the person whose phone sent the
   * message. A request carrying the bot header is either that or refused — it
   * never falls through to the cookie path — and a general group is never sent
   * salaries.
   */
  const bot = await authenticateBot(request);
  if (bot.status === "denied") return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  if (bot.status === "unknown-sender") {
    return NextResponse.json(
      { error: "Your number is not registered in RadoFlow." },
      { status: 403 },
    );
  }
  if (bot.status === "ok" && SENSITIVE_EXPORTS.has(kind) && !mayReceivePay(bot.chat)) {
    return NextResponse.json({ error: "Pay is not shared in this group." }, { status: 403 });
  }

  const session = bot.status === "ok" ? bot.session : await getSession();
  if (!session) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const url = request.nextUrl;
  const format = url.searchParams.get("format") === "pdf" ? "pdf" : "xlsx";
  const profileId = url.searchParams.get("person") ?? "";

  /*
   * A payslip is the one export someone can take without the payroll
   * capability — their own. Anyone else's still needs it.
   */
  const ownPayslip = kind === "payslip" && profileId === session.userId;
  const permitted =
    session.isSuperuser || ownPayslip || session.permissions.has(REQUIRED_PERMISSION[kind]);

  if (!permitted) {
    return NextResponse.json({ error: "Not allowed to download this." }, { status: 403 });
  }

  // The bot has no cookie for row-level security to read; the permission check
  // above, made against the sender's own permissions, is what limits it.
  const supabase =
    bot.status === "ok"
      ? (createServiceClient() as unknown as Awaited<ReturnType<typeof createClient>>)
      : await createClient();
  const today = todayInPakistan();
  const from = url.searchParams.get("from") || `${today.slice(0, 7)}-01`;
  const to = url.searchParams.get("to") || today;
  // One department id, or several joined with commas.
  const deptIds = (url.searchParams.get("dept") ?? "").split(",").filter(Boolean);
  const period = rangeLabel(from, to);

  try {
    /*
     * The gate register, before the people queries below.
     *
     * It shares nothing with the others — no department scope, no payroll
     * arithmetic — so it answers early rather than loading a staff list it
     * will not use.
     */
    if (kind === "gate") {
      const { data: entries } = await supabase
        .from("gate_entries")
        .select("*")
        .gte("happened_at", pakistanDayStartUtc(from))
        .lt("happened_at", pakistanDayStartUtc(nextDay(to)))
        .order("happened_at", { ascending: true });

      const rows = (entries ?? []).map((entry) => [
        formatDateTime(entry.happened_at),
        entry.direction === "out" ? "Out" : "In",
        entry.kind,
        entry.subject,
        entry.party ?? "",
        entry.purpose ?? "",
        entry.reference ?? "",
        entry.quantity ?? "",
        entry.remarks ?? "",
      ]);

      if (format === "pdf") {
        return fileResponse(
          buildTablePdf({
            title: "Gate register",
            subtitle: `${period} · ${rows.length} entries`,
            columns: [
              { header: "When", width: 90 },
              { header: "In/Out", width: 40 },
              { header: "What", width: 50 },
              { header: "Who or what", width: 120 },
              { header: "Company", width: 90 },
              { header: "Purpose", width: 90 },
              { header: "Reference", width: 70 },
            ],
            rows: rows.map((row) => [
              row[0]!,
              row[1]!,
              row[2]!,
              row[3]!,
              row[4]!,
              row[5]!,
              row[6]!,
            ]),
          }),
          filename("gate", "pdf"),
          "application/pdf",
        );
      }

      const sheet: Sheet = {
        name: "Gate register",
        title: "Gate register",
        subtitle: period,
        columns: [
          { header: "When", width: 20, format: "text" },
          { header: "In/Out", width: 8, format: "text" },
          { header: "What", width: 12, format: "text" },
          { header: "Who or what", width: 26, format: "text" },
          { header: "Company or destination", width: 22, format: "text" },
          { header: "Purpose", width: 22, format: "text" },
          { header: "Reference", width: 16, format: "text" },
          { header: "Quantity", width: 12, format: "text" },
          { header: "Remarks", width: 26, format: "text" },
        ],
        rows,
      };

      return fileResponse(buildWorkbook([sheet]), filename("gate", "xlsx"), XLSX);
    }

    /*
     * The documents that read a saved record rather than recomputing one: the
     * canteen register and invoice, a pay run's salary register, and a payslip
     * from a run.
     */
    if (kind === "canteen") {
      return documentResponse(
        await canteenDocument(supabase, {
          from,
          to,
          format,
          deptIds,
          ...(profileId ? { profileId } : {}),
        }),
      );
    }

    if (kind === "canteen-invoice") {
      return documentResponse(
        await canteenInvoiceDocument(supabase, { from, to, format, deptIds }),
      );
    }

    if (kind === "register") {
      return documentResponse(
        await registerDocument(supabase, {
          periodId: url.searchParams.get("period") ?? "",
          format,
          deptIds,
          ...(profileId ? { profileId } : {}),
        }),
      );
    }

    const periodId = url.searchParams.get("period");
    if (kind === "payslip" && periodId) {
      return documentResponse(await payslipFromRun(supabase, { periodId, profileId }));
    }

    const { data: departments } = await supabase.from("departments").select("id, name");
    const deptName = new Map((departments ?? []).map((d) => [d.id, d.name]));
    // Kitchen cards are counted at the canteen; no other file lists them.
    const cardDepartments = await canteenCardDepartmentIds(supabase);
    const departmentOf = (id: string | null) => (id ? (deptName.get(id) ?? "") : "");

    const { data: staffRows } = await supabase
      .from("profiles")
      .select(
        "id, full_name, employee_code, cnic, designation, department_id, worker_type, pay_class, monthly_salary, hourly_rate, duty_hours, sunday_policy, overtime_eligible, flexible_hours, requires_attendance, payroll_exempt, status",
      )
      .eq("status", "active")
      .order("full_name");

    const everyone = withoutCanteenCards(staffRows ?? [], cardDepartments);
    const byDept = deptIds.length
      ? everyone.filter((p) => p.department_id && deptIds.includes(p.department_id))
      : everyone;
    const deptScopeNote =
      deptIds.length === 1
        ? (deptName.get(deptIds[0]!) ?? "Department")
        : deptIds.length > 1
          ? `${deptIds.length} departments`
          : "Whole factory";

    /*
     * The third scope, on top of the factory and the department: one person,
     * by their internal id or by the company roll number on their card — the
     * number a supervisor actually has in front of them, not a UUID nobody
     * can read off a terminal. Every kind below is scoped by this, not by
     * `byDept` directly, so "whole factory, a department, or one roll
     * number" is one rule rather than three kinds that each learned it on
     * their own.
     */
    const staff = profileId
      ? byDept.filter((p) => p.id === profileId || p.employee_code === profileId)
      : byDept;
    if (profileId && staff.length === 0) {
      return NextResponse.json({ error: "No such person." }, { status: 404 });
    }
    const scopeNote = profileId && staff.length === 1 ? staff[0]!.full_name : deptScopeNote;

    // ---- People ------------------------------------------------------------
    if (kind === "people" || kind === "pay") {
      const columns = [
        { header: "Unique ID", width: 16, format: "text" as const },
        { header: "Name", width: 26, format: "text" as const },
        { header: "Department", width: 20, format: "text" as const },
        { header: "Designation", width: 18, format: "text" as const },
        { header: "Paid as", width: 12, format: "text" as const },
        { header: "Monthly salary", width: 16, format: "money" as const },
        { header: "Salary covers (h)", width: 15, format: "number" as const },
        { header: "Earns overtime", width: 14, format: "text" as const },
        { header: "Sunday", width: 15, format: "text" as const },
        { header: "Paid from attendance", width: 18, format: "text" as const },
        { header: "Fixed in/out time", width: 15, format: "text" as const },
        { header: "CNIC", width: 18, format: "text" as const },
      ];

      const rows = groupedByDepartment(
        staff,
        (p) => departmentOf(p.department_id),
        (p) => [
          p.employee_code,
          p.full_name,
          departmentOf(p.department_id),
          p.designation ?? "",
          p.worker_type === "contractor" ? "Contractor" : "Employee",
          Number(p.monthly_salary),
          Number(p.duty_hours),
          p.overtime_eligible ? "Yes" : "No",
          p.sunday_policy,
          p.requires_attendance ? "Yes" : "No",
          p.flexible_hours ? "No" : "Yes",
          p.cnic ?? "",
        ],
      );

      const total = staff.reduce((t, p) => t + Number(p.monthly_salary), 0);

      if (format === "pdf") {
        return fileResponse(
          buildTablePdf({
            title: `People and pay — ${scopeNote}`,
            subtitle: `${staff.length} active · generated ${today}`,
            columns: [
              { header: "Code", width: 60 },
              { header: "Name", width: 150 },
              { header: "Department", width: 110 },
              { header: "Paid as", width: 60 },
              { header: "Duty", width: 40, align: "right" },
              { header: "Salary", width: 80, align: "right" },
            ],
            rows: groupedByDepartment(
              staff,
              (p) => departmentOf(p.department_id),
              (p) => [
                p.employee_code,
                p.full_name,
                departmentOf(p.department_id),
                !p.requires_attendance
                  ? "Fixed"
                  : p.flexible_hours
                    ? "By hours"
                    : p.worker_type === "contractor"
                      ? "Contract"
                      : "Shift",
                `${Number(p.duty_hours)}h`,
                money(Number(p.monthly_salary)),
              ],
            ),
            totals: ["Total", `${staff.length} people`, "", "", "", money(total)],
          }),
          filename("people", "pdf"),
          "application/pdf",
        );
      }

      return fileResponse(
        buildWorkbook([
          {
            name: "People",
            title: `People and pay — ${scopeNote}`,
            columns,
            rows,
            totals: ["", `${staff.length} people`, "", "", "", total, "", "", "", "", "", ""],
          },
        ]),
        filename("people", "xlsx"),
        XLSX,
      );
    }

    // ---- Attendance log: every day's check-in and check-out ----------------
    if (kind === "attendance-log") {
      // `staff` is already scoped to this one person, if `person` named one.
      const people = staff;

      // Every date in the range, so a day with no punches shows as such
      // instead of silently not being in the file. A range too long to list is
      // refused rather than cut short: a file that quietly stops at day 93
      // reads as a factory that stopped coming in.
      if (from > to) {
        return NextResponse.json(
          { error: "The start date is after the end date." },
          { status: 400 },
        );
      }
      const dates: string[] = [];
      for (let d = from; d <= to; d = nextDay(d)) {
        dates.push(d);
        if (dates.length > MAX_LOG_DAYS) {
          return NextResponse.json(
            { error: `Choose a range of at most ${MAX_LOG_DAYS} days.` },
            { status: 400 },
          );
        }
      }

      const logRows = await selectAllInBatches<LogRow>(
        people.map((p) => p.id),
        (ids, first, last) =>
          supabase
            .from("attendance_days")
            .select(
              "profile_id, work_date, first_in, last_out, regular_hours, status, minutes_late, is_late, day_type, hours_are_final, note",
            )
            .in("profile_id", ids)
            .gte("work_date", from)
            .lte("work_date", to)
            .order("profile_id")
            .order("work_date")
            .range(first, last),
        `Could not read attendance for ${from} to ${to}`,
      );

      const label = (status: string) =>
        status.charAt(0).toUpperCase() + status.slice(1).replaceAll("_", " ");

      /*
       * What the day was, in the words of the register page: a punch in with a
       * punch out is Present, a punch in alone is a missing check-out (still on
       * the floor, if it is today), and no punch at all is Absent — unless
       * attendance is not required of that person, or it is a Sunday.
       */
      const stateOf = (person: (typeof people)[number], row: LogRow | undefined, date: string) => {
        if (row?.first_in) {
          if (!row.last_out) return "No check-out";
          return row.status && row.status !== "pending" ? label(row.status) : "Present";
        }
        if (row?.status && row.status !== "pending" && row.status !== "absent") {
          return label(row.status);
        }
        if (new Date(`${date}T00:00:00Z`).getUTCDay() === 0) return "Sunday";
        return person.requires_attendance ? "Absent" : "Not required";
      };

      const dayOf = new Map(logRows.map((row) => [`${row.profile_id}|${row.work_date}`, row]));
      // The register page asks for the file grouped by date, then department,
      // then name; the attendance log keeps one person's days together — but
      // both read department by department, never one flat alphabetical list.
      const byDay = url.searchParams.get("order") === "date";
      const sorted = [...people].sort(
        (a, b) =>
          departmentOf(a.department_id).localeCompare(departmentOf(b.department_id)) ||
          a.full_name.localeCompare(b.full_name),
      );
      const peopleByDepartment = new Map<string, number>();
      for (const p of sorted) {
        const d = departmentOf(p.department_id) || "Unassigned";
        peopleByDepartment.set(d, (peopleByDepartment.get(d) ?? 0) + 1);
      }

      // Sunday and holiday work, written as duty x 2.
      const sundayCell = (person: (typeof people)[number], row: LogRow | undefined) => {
        if (!row) return "";
        const day: AttendanceDay = {
          workDate: row.work_date,
          dayType: (row.day_type ?? "workday") as DayType,
          hoursWorked: Number(row.regular_hours ?? 0),
          status: (row.status ?? "pending") as AttendanceDay["status"],
          hoursAreFinal: row.hours_are_final ?? false,
          doubleDuty: isDoubleDutyNote(row.note),
        };
        if (!isDoubleDutyDay(day)) return "";
        const duty = Number(person.duty_hours ?? 8);
        const paid = splitDayHours(day, DEFAULT_PAY_RULE, duty, {
          overtimeEligible: person.overtime_eligible,
          sundayPolicy: person.sunday_policy,
        }).overtime;
        const onDuty = Math.min(paid, duty * (day.doubleDuty ? 2 : 1));
        return sundayHoursText(onDuty, paid - onDuty);
      };

      const build = (date: string, person: (typeof people)[number]) => {
        const row = dayOf.get(`${person.id}|${date}`);
        return {
          iso: date,
          date: formatDate(date),
          code: person.employee_code,
          name: person.full_name,
          department: departmentOf(person.department_id),
          checkIn: row?.first_in ? formatTime(row.first_in) : "—",
          checkOut: row?.last_out ? formatTime(row.last_out) : "—",
          hours: hours(Number(row?.regular_hours ?? 0)),
          sunday: sundayCell(person, row),
          // A flexible-hours person is never late, whatever the stored flag says,
          // and nobody is late for a day off or a holiday — payroll deducts none.
          late:
            row &&
            !person.flexible_hours &&
            row.is_late &&
            row.day_type !== "off" &&
            row.day_type !== "holiday"
              ? (row.minutes_late ?? 0)
              : 0,
          status: stateOf(person, row, date),
          punched: Boolean(row?.first_in),
        };
      };

      const table = byDay
        ? dates.flatMap((date) => sorted.map((person) => build(date, person)))
        : sorted.flatMap((person) => dates.map((date) => build(date, person)));

      const totalHours = hours(table.reduce((t, r) => t + r.hours, 0));
      const title = `Check-in and check-out log — ${profileId ? (people[0]?.full_name ?? "") : scopeNote}`;
      const cells = (r: (typeof table)[number]) => [
        r.date,
        r.code,
        r.name,
        r.department,
        r.checkIn,
        r.checkOut,
        r.hours,
        r.sunday,
        r.late,
        r.status,
      ];
      // Only one tone per row, matching the colour the live screens use for the
      // same day: absent outranks late, since a day can't be both.
      const toneOf = (r: { status: string; late: number }) =>
        r.status === "Absent"
          ? ({ tone: "absent" } as const)
          : r.late > 0
            ? ({ tone: "late" } as const)
            : {};

      /*
       * "Till now": one line per person for everything from the start date up to
       * this moment, so a supervisor at 2 p.m. can see who has come in, who is
       * still absent and how many hours are in so far. A day still open (checked
       * in, not yet out) counts as present and is marked, not hidden.
       */
      if (url.searchParams.get("report") === "till") {
        const asOf = formatDateTime(new Date());
        const tillRow = (person: (typeof sorted)[number]) => {
          const mine = table.filter((r) => r.code === person.employee_code);
          const punched = mine.filter((r) => r.punched);
          const last = punched[punched.length - 1];
          return [
            person.employee_code,
            person.full_name,
            departmentOf(person.department_id),
            punched.length,
            mine.filter((r) => r.status === "Absent").length,
            mine.filter((r) => r.late > 0).length,
            mine.filter((r) => r.status === "No check-out").length,
            hours(mine.reduce((t, r) => t + r.hours, 0)),
            last ? `${last.date} ${last.checkIn}` : "—",
            last ? (last.checkOut === "—" ? "Still in" : `${last.date} ${last.checkOut}`) : "—",
          ] as const;
        };
        const lines = groupedByDepartment(
          sorted,
          (p) => departmentOf(p.department_id),
          (person) => tillRow(person) as unknown as (string | number)[],
        );
        const tillTitle = `Check-in and check-out till now — ${profileId ? (people[0]?.full_name ?? "") : scopeNote}`;
        const tillSubtitle = `${period} · as of ${asOf}`;
        const rawLines = sorted.map(tillRow);
        const sum = (index: number) => rawLines.reduce((t, l) => t + Number(l[index]), 0);
        const totalsRow = [
          "Total",
          `${rawLines.length} people`,
          "",
          sum(3),
          sum(4),
          sum(5),
          sum(6),
          hours(sum(7)),
          "",
          "",
        ];

        if (format === "pdf") {
          return fileResponse(
            buildTablePdf({
              title: tillTitle,
              subtitle: tillSubtitle,
              columns: [
                { header: "Code", width: 50 },
                { header: "Name", width: 120 },
                { header: "Department", width: 90 },
                { header: "Present", width: 40, align: "right" },
                { header: "Absent", width: 40, align: "right" },
                { header: "Late", width: 34, align: "right" },
                { header: "No out", width: 38, align: "right" },
                { header: "Hours", width: 42, align: "right" },
                { header: "Last check in", width: 82 },
                { header: "Last check out", width: 82 },
              ],
              rows: lines,
              totals: totalsRow,
              orientation: "landscape",
            }),
            filename("check-in-out-till-now", "pdf"),
            "application/pdf",
          );
        }

        return fileResponse(
          buildWorkbook([
            {
              name: "Till now",
              title: tillTitle,
              subtitle: tillSubtitle,
              columns: [
                { header: "Unique ID", width: 14, format: "text" },
                { header: "Name", width: 26, format: "text" },
                { header: "Department", width: 20, format: "text" },
                { header: "Days present", width: 13, format: "number" },
                { header: "Days absent", width: 13, format: "number" },
                { header: "Late days", width: 11, format: "number" },
                { header: "No check-out", width: 13, format: "number" },
                { header: "Hours", width: 10, format: "hours" },
                { header: "Last check in", width: 20, format: "text" },
                { header: "Last check out", width: 20, format: "text" },
              ],
              rows: lines,
              totals: totalsRow,
            },
          ]),
          filename("check-in-out-till-now", "xlsx"),
          XLSX,
        );
      }

      if (format === "pdf") {
        return fileResponse(
          buildTablePdf({
            title,
            subtitle: `${period} · ${people.length} ${people.length === 1 ? "person" : "people"} · ${table.length} rows`,
            columns: [
              { header: "Date", width: 62 },
              { header: "Code", width: 52 },
              { header: "Name", width: 130 },
              { header: "Department", width: 92 },
              { header: "Check in", width: 56 },
              { header: "Check out", width: 56 },
              { header: "Hours", width: 40, align: "right" },
              { header: "Sunday x2 (h)", width: 84, align: "right" },
              { header: "Late (min)", width: 44, align: "right" },
              { header: "Status", width: 58 },
            ],
            rows: withDepartmentHeadings(
              table,
              byDay ? (r) => `${r.iso}|${r.department}` : (r) => r.department,
              (r) => r.department,
              peopleByDepartment,
              (r) => ({ cells: cells(r), ...toneOf(r) }),
            ),
            totals: ["Total", "", `${people.length} people`, "", "", "", totalHours, "", "", ""],
            orientation: "landscape",
          }),
          filename("attendance-log", "pdf"),
          "application/pdf",
        );
      }

      // One line per date: the headcount a supervisor reads off at day's end.
      const perDate = dates.map((date) => {
        const day = table.filter((r) => r.iso === date);
        const count = (status: string) => day.filter((r) => r.status === status).length;
        return [
          formatDate(date),
          day.filter((r) => r.punched).length,
          count("No check-out"),
          count("Absent"),
          day.filter((r) => r.late > 0).length,
          hours(day.reduce((t, r) => t + r.hours, 0)),
        ];
      });

      // One sheet per day (up to a month), for the report handed over day by day.
      const daySheets = byDay
        ? dates.slice(0, 31).map((date) => {
            const day = table.filter((r) => r.iso === date);
            return {
              name: formatDate(date).slice(0, 6),
              title: `${title} — ${formatDate(date)}`,
              subtitle: `${day.filter((r) => r.punched).length} came in · ${day.filter((r) => r.status === "Absent").length} absent`,
              columns: [
                { header: "Unique ID", width: 14, format: "text" as const },
                { header: "Name", width: 26, format: "text" as const },
                { header: "Department", width: 20, format: "text" as const },
                { header: "Check in", width: 12, format: "text" as const },
                { header: "Check out", width: 12, format: "text" as const },
                { header: "Hours", width: 10, format: "hours" as const },
                { header: "Sunday x2 (h)", width: 20, format: "text" as const },
                { header: "Late (min)", width: 11, format: "number" as const },
                { header: "Status", width: 14, format: "text" as const },
              ],
              rows: withDepartmentHeadings(
                day,
                (r) => r.department,
                (r) => r.department,
                peopleByDepartment,
                (r) => ({
                  cells: [
                    r.code,
                    r.name,
                    r.department,
                    r.checkIn,
                    r.checkOut,
                    r.hours,
                    r.sunday,
                    r.late,
                    r.status,
                  ],
                  ...toneOf(r),
                }),
              ),
              totals: [
                "",
                `${day.length} people`,
                "",
                "",
                "",
                hours(day.reduce((t, r) => t + r.hours, 0)),
                "",
                "",
                "",
              ],
            };
          })
        : [];

      return fileResponse(
        buildWorkbook([
          {
            name: "Check-in and check-out",
            title,
            subtitle: period,
            columns: [
              { header: "Date", width: 14, format: "text" },
              { header: "Unique ID", width: 14, format: "text" },
              { header: "Name", width: 26, format: "text" },
              { header: "Department", width: 20, format: "text" },
              { header: "Check in", width: 12, format: "text" },
              { header: "Check out", width: 12, format: "text" },
              { header: "Hours", width: 10, format: "hours" },
              { header: "Sunday x2 (h)", width: 20, format: "text" },
              { header: "Late (min)", width: 11, format: "number" },
              { header: "Status", width: 14, format: "text" },
            ],
            rows: withDepartmentHeadings(
              table,
              byDay ? (r) => `${r.iso}|${r.department}` : (r) => r.department,
              (r) => r.department,
              peopleByDepartment,
              (r) => ({ cells: cells(r), ...toneOf(r) }),
            ),
            totals: ["", "", `${people.length} people`, "", "", "", totalHours, "", "", ""],
          },
          {
            name: "Each day",
            title: `${title} — headcount`,
            subtitle: period,
            columns: [
              { header: "Date", width: 14, format: "text" },
              { header: "Came in", width: 12, format: "number" },
              { header: "No check-out", width: 14, format: "number" },
              { header: "Absent", width: 12, format: "number" },
              { header: "Late", width: 10, format: "number" },
              { header: "Hours", width: 12, format: "hours" },
            ],
            rows: perDate,
          },
          ...daySheets,
          {
            name: "By date",
            title: `${title} (in – out)`,
            subtitle: period,
            columns: [
              { header: "Unique ID", width: 14, format: "text" },
              { header: "Name", width: 26, format: "text" },
              { header: "Department", width: 20, format: "text" },
              ...dates.map((d) => ({
                header: formatDate(d).slice(0, 6),
                width: 15,
                format: "text" as const,
              })),
            ],
            rows: groupedByDepartment(
              sorted,
              (p) => departmentOf(p.department_id),
              (person) => [
                person.employee_code,
                person.full_name,
                departmentOf(person.department_id),
                ...dates.map((date) => {
                  const row = dayOf.get(`${person.id}|${date}`);
                  const a = row?.first_in ? formatTime(row.first_in) : "";
                  const b = row?.last_out ? formatTime(row.last_out) : "";
                  return a || b ? `${a || "?"} – ${b || "?"}` : "";
                }),
              ],
            ),
          },
        ]),
        filename("attendance-log", "xlsx"),
        XLSX,
      );
    }

    // ---- Attendance --------------------------------------------------------
    if (kind === "attendance") {
      const dayRows = await selectAllInBatches<DayRow>(
        staff.map((p) => p.id),
        (ids, first, last) =>
          supabase
            .from("attendance_days")
            .select(
              "profile_id, work_date, regular_hours, day_type, status, minutes_late, is_late, hours_are_final, note",
            )
            .in("profile_id", ids)
            .gte("work_date", from)
            .lte("work_date", to)
            .order("profile_id")
            .order("work_date")
            .range(first, last),
        `Could not read attendance for ${from} to ${to}`,
      );

      const byPerson = new Map<string, DayRow[]>();
      for (const row of dayRows) {
        byPerson.set(row.profile_id, [...(byPerson.get(row.profile_id) ?? []), row]);
      }

      const computed = staff.map((person) => {
        const rows = byPerson.get(person.id) ?? [];
        const days: AttendanceDay[] = rows.map((row) => ({
          workDate: row.work_date,
          dayType: (row.day_type ?? "workday") as DayType,
          hoursWorked: Number(row.regular_hours ?? 0),
          status: (row.status ?? "pending") as AttendanceDay["status"],
          minutesLate: row.minutes_late ?? 0,
          hoursAreFinal: row.hours_are_final ?? false,
          doubleDuty: isDoubleDutyNote(row.note),
        }));
        const buckets = days.map((d) =>
          splitDayHours(d, DEFAULT_PAY_RULE, Number(person.duty_hours), {
            overtimeEligible: person.overtime_eligible,
            sundayPolicy: person.sunday_policy,
          }),
        );
        return {
          person,
          workingDays: countWorkingDays(days),
          duty: buckets.reduce((t, b) => t + b.regular, 0),
          overtime: buckets.reduce((t, b) => t + b.overtime + b.weekend + b.holiday, 0),
          late: person.flexible_hours ? 0 : rows.filter((row) => row.is_late).length,
          lateMinutes: person.flexible_hours
            ? 0
            : rows.reduce((t, row) => t + (row.is_late ? (row.minutes_late ?? 0) : 0), 0),
          absent: rows.filter((row) => row.status === "absent").length,
        };
      });

      const columns = [
        { header: "Unique ID", width: 15, format: "text" as const },
        { header: "Name", width: 26, format: "text" as const },
        { header: "Department", width: 20, format: "text" as const },
        { header: "Working days", width: 13, format: "number" as const },
        { header: "Duty hours", width: 13, format: "hours" as const },
        { header: "Overtime hours", width: 14, format: "hours" as const },
        { header: "Late days", width: 11, format: "number" as const },
        { header: "Minutes late", width: 13, format: "number" as const },
        { header: "Absent days", width: 12, format: "number" as const },
      ];

      const rows = groupedByDepartment(
        computed,
        (c) => departmentOf(c.person.department_id),
        (c) => [
          c.person.employee_code,
          c.person.full_name,
          departmentOf(c.person.department_id),
          c.workingDays,
          hours(c.duty),
          hours(c.overtime),
          c.late,
          c.lateMinutes,
          c.absent,
        ],
      );

      const sum = (pick: (c: (typeof computed)[number]) => number) =>
        computed.reduce((t, c) => t + pick(c), 0);
      const totals = [
        "",
        `${computed.length} people`,
        "",
        sum((c) => c.workingDays),
        hours(sum((c) => c.duty)),
        hours(sum((c) => c.overtime)),
        sum((c) => c.late),
        sum((c) => c.lateMinutes),
        sum((c) => c.absent),
      ];

      if (format === "pdf") {
        return fileResponse(
          buildTablePdf({
            title: `Attendance — ${scopeNote}`,
            subtitle: period,
            columns: [
              { header: "Code", width: 58 },
              { header: "Name", width: 140 },
              { header: "Department", width: 100 },
              { header: "Days", width: 38, align: "right" },
              { header: "Duty h", width: 48, align: "right" },
              { header: "OT h", width: 44, align: "right" },
              { header: "Late", width: 36, align: "right" },
              { header: "Absent", width: 42, align: "right" },
            ],
            rows: groupedByDepartment(
              computed,
              (c) => departmentOf(c.person.department_id),
              (c) => [
                c.person.employee_code,
                c.person.full_name,
                departmentOf(c.person.department_id),
                c.workingDays,
                hours(c.duty),
                hours(c.overtime),
                c.late,
                c.absent,
              ],
            ),
            totals: [
              "Total",
              `${computed.length} people`,
              "",
              totals[3]!,
              totals[4]!,
              totals[5]!,
              totals[6]!,
              totals[8]!,
            ],
            highlights: [
              { label: "People", value: String(computed.length) },
              { label: "Working days", value: String(totals[3]) },
              { label: "Overtime hours", value: String(totals[5]) },
              { label: "Late arrivals", value: String(totals[6]) },
            ],
          }),
          filename("attendance", "pdf"),
          "application/pdf",
        );
      }

      return fileResponse(
        buildWorkbook([
          {
            name: "Attendance",
            title: `Attendance — ${scopeNote}`,
            subtitle: period,
            columns,
            rows,
            totals,
          },
        ]),
        filename("attendance", "xlsx"),
        XLSX,
      );
    }

    // ---- Payroll and payslips: priced by the payroll engine itself ---------
    // `staff` is already scoped to one person when `person` named one — a
    // payslip is always exactly one person's, so it insists on that rather
    // than silently printing whoever sorted first.
    if (kind === "payslip" && !profileId) {
      return NextResponse.json({ error: "No such person." }, { status: 404 });
    }
    const targets = staff;

    const outcome = await estimateSalaries(
      supabase,
      targets.map((p) => p.id),
      from,
      to,
      { includeLedger: true, keepAbsent: true },
    );
    const personOf = new Map(targets.map((p) => [p.id, p]));

    const items: RegisterItem[] = outcome.estimates.map(({ employee, result }) => {
      const person = personOf.get(employee.id);
      return {
        profileId: employee.id,
        name: employee.fullName,
        code: employee.employeeCode,
        designation: person?.designation ?? "",
        department: departmentOf(person?.department_id ?? null) || "Unassigned",
        monthlySalary: employee.monthlySalary,
        workingDays: result.workingDays,
        basePay: result.basePay,
        overtimeHours: result.hours.overtime + result.hours.weekend + result.hours.holiday,
        overtimePay: result.otPay + result.weekendPay + result.holidayPay,
        gross: result.gross,
        withheld: result.deductions + result.tax,
        net: result.net,
        lines: result.lines,
      };
    });

    if (kind === "payslip") {
      const person = targets[0]!;
      const estimate = outcome.estimates[0];
      const item = items[0];
      const contractor = person.worker_type === "contractor";

      return documentResponse(
        await livePayslipDocument(supabase, {
          name: person.full_name,
          code: person.employee_code,
          department: departmentOf(person.department_id),
          designation: person.designation ?? "",
          profileId: person.id,
          from,
          to,
          monthlySalary: Number(person.monthly_salary),
          dutyHours: Number(person.duty_hours ?? 8),
          workingDays: item?.workingDays ?? 0,
          overtimeHours: item?.overtimeHours ?? 0,
          daysAbsent: estimate?.result.daysAbsent ?? 0,
          lines: contractor
            ? [
                {
                  code: "CONTRACT",
                  label: "Contract amount",
                  kind: "base",
                  amount: Number(person.monthly_salary),
                },
              ]
            : (item?.lines ?? []),
          net: contractor ? Number(person.monthly_salary) : (item?.net ?? 0),
          contractor,
        }),
      );
    }

    return documentResponse(registerFromItems(items, { from, to, scope: scopeNote, format }));
  } catch (error) {
    // A short read must never become a file of zeros: say what failed instead.
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not build this download." },
      { status: 500 },
    );
  }
}
