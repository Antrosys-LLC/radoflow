/**
 * Every active person by department: terminal number, name, designation,
 * salary, whether attendance is tracked, and joining date.
 *
 *   JITI_ALIAS='{"@":"E:/Rado/radoflow/src"}' npx jiti scripts/export-users-pdf.ts
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const envFile = new URL("../.env.local", import.meta.url);
if (existsSync(envFile)) process.loadEnvFile(envFile);
const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});
const { buildTablePdf } = await import("@/lib/export/pdf");
const { generatedStamp } = await import("@/lib/export/brand");

const rows: any[] = [];
for (let o = 0; ; o += 1000) {
  const { data, error } = await supabase
    .from("profiles")
    .select("employee_code,device_pin,full_name,designation,monthly_salary,requires_attendance,payroll_exempt,worker_type,status,joined_on,departments(name)")
    .range(o, o + 999);
  if (error) throw error;
  rows.push(...data);
  if (data.length < 1000) break;
}

const people = rows.filter((p) => p.status === "active" && !/^CARD \d+$/.test(p.full_name) && p.departments?.name !== "Canteen Cards");
const byDept = new Map<string, any[]>();
for (const p of people) {
  const d = p.departments?.name ?? "No department";
  byDept.set(d, [...(byDept.get(d) ?? []), p]);
}
const tracking = (p: any) => (p.payroll_exempt ? "Not on payroll" : p.worker_type === "contractor" ? "Contract" : p.requires_attendance ? "Tracked" : "Not tracked");
const money = (n: number) => Number(n).toLocaleString("en-PK");

const out: any[] = [];
let total = 0;
for (const [dept, list] of [...byDept].sort((a, b) => a[0].localeCompare(b[0]))) {
  list.sort((a, b) => Number(a.device_pin ?? 1e9) - Number(b.device_pin ?? 1e9) || a.full_name.localeCompare(b.full_name));
  out.push({ group: dept });
  for (const p of list) {
    out.push([p.device_pin ?? "—", p.full_name, p.designation ?? "", p.monthly_salary ? money(p.monthly_salary) : "—", tracking(p), p.joined_on ?? ""]);
  }
  const sum = list.reduce((s, p) => s + Number(p.monthly_salary ?? 0), 0);
  total += sum;
  out.push({ subtotal: [`${list.length} people`, "", "", money(sum), "", ""] });
}

const count = (s: string) => rows.filter((p) => p.status === s).length;
const pdf = buildTablePdf({
  title: "RadoFlow — Active Staff",
  subtitle: `As of ${new Date().toLocaleDateString("en-GB", { timeZone: "Asia/Karachi" })}. ${count("suspended")} suspended and ${count("terminated")} terminated are not listed.`,
  columns: [
    { header: "Terminal no.", width: 62 },
    { header: "Name", width: 190 },
    { header: "Designation", width: 130 },
    { header: "Salary (Rs)", width: 80, align: "right" },
    { header: "Attendance", width: 85 },
    { header: "Joined", width: 75 },
  ],
  rows: out,
  highlights: [
    { label: "Active people", value: String(people.length) },
    { label: "Departments", value: String(byDept.size) },
    { label: "Monthly salaries", value: `Rs ${money(total)}` },
  ],
  footer: generatedStamp(),
});
mkdirSync("exports", { recursive: true });
const file = `exports/radoflow-active-staff-${new Date().toISOString().slice(0, 10)}.pdf`;
writeFileSync(file, pdf);
console.log(file, people.length, "people");
