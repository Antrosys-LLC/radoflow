/**
 * Every person by department: code, name, salary, shift and hours, and whether
 * attendance is required.
 *
 *   JITI_ALIAS='{"@":"E:/Rado/radoflow/src"}' npx jiti scripts/export-staff-register.ts
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const envFile = new URL("../.env.local", import.meta.url);
if (existsSync(envFile)) process.loadEnvFile(envFile);
const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});
const { buildWorkbook } = await import("@/lib/export/xlsx");

async function all(table: string, cols: string) {
  const rows: any[] = [];
  for (let o = 0; ; o += 1000) {
    const { data, error } = await supabase.from(table).select(cols).range(o, o + 999);
    if (error) throw error;
    rows.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  return rows;
}
const people = await all(
  "profiles",
  "id,employee_code,device_pin,full_name,status,designation,department_id,pay_class,monthly_salary,hourly_rate,requires_attendance,flexible_hours,duty_hours,shift_id,overtime_eligible,payroll_exempt,sunday_policy,worker_type,ot_hourly_rate,weekend_hourly_rate,holiday_hourly_rate,left_on",
);
const depts = new Map((await all("departments", "id,name,contract_amount,default_worker_type")).map((d) => [d.id, d]));
const shifts = new Map((await all("shifts", "id,name,starts_at,ends_at,overtime_until")).map((s) => [s.id, s]));
const hm = (t: string | null) => (t ? t.slice(0, 5) : "");

function hoursBetween(a: string, b: string) {
  const [h1, m1] = a.split(":").map(Number), [h2, m2] = b.split(":").map(Number);
  let d = h2! * 60 + m2! - (h1! * 60 + m1!);
  if (d <= 0) d += 1440;
  return d / 60;
}

function describe(p: any) {
  const s = p.shift_id ? shifts.get(p.shift_id) : null;
  const duty = Number(p.duty_hours ?? 8);
  const shiftText = s ? `${s.name} ${hm(s.starts_at)}-${hm(s.ends_at)}` : "No shift";
  let hoursPlan = "";
  if (!s) hoursPlan = `${duty} h duty`;
  else {
    const len = hoursBetween(s.starts_at, s.ends_at);
    const otEnd = s.overtime_until ? hoursBetween(s.ends_at, s.overtime_until) : 0;
    const total = len + otEnd;
    const ot = Math.max(0, total - duty);
    hoursPlan =
      `${duty} h duty` +
      (ot > 0 && p.overtime_eligible ? ` + ${ot} h overtime = ${total} h` : p.overtime_eligible ? "" : " (no overtime)");
  }
  let attendance: string;
  if (p.worker_type === "contractor") attendance = "Contract firm - billed once, attendance recorded for checking";
  else if (!p.requires_attendance && p.flexible_hours) attendance = "Not required - fixed salary, no time limit";
  else if (!p.requires_attendance) attendance = "Not required - fixed salary";
  else if (p.flexible_hours) attendance = "Required - flexible hours (paid for completing duty hours, never late)";
  else attendance = "Required - on shift";
  return { shiftText, hoursPlan, attendance };
}

const byDept = new Map<string, any[]>();
for (const p of people) {
  const d = p.department_id ? (depts.get(p.department_id)?.name ?? "No department") : "No department";
  (byDept.get(d) ?? byDept.set(d, []).get(d)!).push(p);
}
const names = [...byDept.keys()].sort((a, b) => a.localeCompare(b));
const code = (p: any) => p.device_pin ?? p.employee_code ?? "";
const sortKey = (p: any) => (Number.isFinite(Number(code(p))) && code(p) !== "" ? Number(code(p)) : 1e9);

const columns = [
  { header: "Company code", width: 12, format: "text" as const },
  { header: "Name", width: 28 },
  { header: "Status", width: 11 },
  { header: "Designation", width: 18 },
  { header: "Salary type", width: 11 },
  { header: "Monthly salary (Rs)", width: 14, format: "money" as const },
  { header: "Shift", width: 22 },
  { header: "Hours plan", width: 30 },
  { header: "Attendance required?", width: 11 },
  { header: "Attendance rule", width: 52 },
  { header: "Overtime paid?", width: 10 },
  { header: "Overtime Rs/h", width: 11, format: "money" as const },
  { header: "Weekend Rs/h", width: 11, format: "money" as const },
  { header: "Holiday Rs/h", width: 11, format: "money" as const },
  { header: "Sunday", width: 10 },
  { header: "On payroll?", width: 10 },
];
const rows: any[] = [];
const summary: any[] = [];
const tot = { n: 0, act: 0, req: 0, sal: 0 };
for (const d of names) {
  const list = byDept.get(d)!.sort((a, b) => sortKey(a) - sortKey(b) || a.full_name.localeCompare(b.full_name));
  const act = list.filter((p) => p.status === "active");
  const dep = [...depts.values()].find((x) => x.name === d);
  const req = act.filter((p) => p.requires_attendance && p.worker_type !== "contractor").length;
  const sal = act.reduce(
    (n, p) => n + (p.payroll_exempt || p.worker_type === "contractor" ? 0 : Number(p.monthly_salary ?? 0)),
    0,
  );
  rows.push({
    group: `${d} - ${act.length} active of ${list.length}${dep?.contract_amount ? ` - contract amount Rs ${Number(dep.contract_amount).toLocaleString("en-US")}` : ""}`,
  });
  for (const p of list) {
    const x = describe(p);
    rows.push({
      tone: p.status === "active" ? undefined : "absent",
      cells: [
        code(p), p.full_name, p.status, p.designation ?? "", p.pay_class ?? "", Number(p.monthly_salary ?? 0),
        x.shiftText, x.hoursPlan, p.requires_attendance ? "Yes" : "No", x.attendance,
        p.overtime_eligible ? "Yes" : "No", p.ot_hourly_rate ?? "", p.weekend_hourly_rate ?? "",
        p.holiday_hourly_rate ?? "", p.sunday_policy ?? "", p.payroll_exempt ? "No (exempt)" : "Yes",
      ],
    });
  }
  rows.push({ subtotal: ["", `${d} total`, `${act.length} active`, "", "", sal, "", "", `${req} required`, "", "", "", "", "", "", ""] });
  summary.push([d, list.length, act.length, req, act.length - req, sal]);
  tot.n += list.length; tot.act += act.length; tot.req += req; tot.sal += sal;
}
const stamp = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Karachi", dateStyle: "medium", timeStyle: "short" }).format(new Date());
const sheets: any[] = [
  {
    name: "Summary",
    title: "Staff register - summary by department",
    subtitle: stamp,
    orientation: "landscape",
    columns: [
      { header: "Department", width: 28 },
      { header: "People", width: 10, format: "number" },
      { header: "Active", width: 10, format: "number" },
      { header: "Attendance required", width: 12, format: "number" },
      { header: "Not required / contract", width: 12, format: "number" },
      { header: "Monthly salary bill (Rs)", width: 16, format: "money" },
    ],
    rows: summary,
    totals: ["Whole factory", tot.n, tot.act, tot.req, tot.act - tot.req, tot.sal],
  },
  {
    name: "Staff register",
    title: "Staff register - every person by department",
    subtitle: `${stamp} - orange rows are not active - salary is the monthly figure; paid as daily rate x days worked unless fixed`,
    orientation: "landscape",
    columns,
    rows,
  },
];
const shiftRows = [...shifts.values()].map((s) => [
  s.name, hm(s.starts_at), hm(s.ends_at), hm(s.overtime_until),
  hoursBetween(s.starts_at, s.ends_at), s.overtime_until ? hoursBetween(s.ends_at, s.overtime_until) : 0,
]);
sheets.push({
  name: "Shifts",
  title: "Shifts",
  columns: [
    { header: "Shift", width: 20 }, { header: "Starts", width: 9 }, { header: "Ends", width: 9 },
    { header: "Overtime until", width: 12 }, { header: "Shift hours", width: 10, format: "number" },
    { header: "Overtime window (h)", width: 12, format: "number" },
  ],
  rows: shiftRows,
});

mkdirSync("exports", { recursive: true });
const file = `exports/staff-register-${new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date())}.xlsx`;
writeFileSync(file, buildWorkbook(sheets));
console.log(file, tot, names.length, "departments");
