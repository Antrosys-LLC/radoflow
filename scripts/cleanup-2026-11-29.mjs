import { readFileSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { readWorkers } from "./lib/read-workers-xlsx.mjs";
for (const line of readFileSync("E:/Rado/radoflow/.env.local", "utf8").split(/\r?\n/)) {
  const at = line.indexOf("="); if (at < 1 || line.trim().startsWith("#")) continue;
  const k = line.slice(0, at).trim(); if (!process.env[k]) process.env[k] = line.slice(at + 1).trim().replace(/^["']|["']$/g, "");
}
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const letters = (s) => String(s).toUpperCase().replace(/[^A-Z]/g, "");
const TODAY = "2026-11-29";
const log = { removed: [], renamed: [], failures: [] };

const profiles = (await db.from("profiles").select("*").eq("status", "active")).data;
const used = new Set((await db.from("profiles").select("employee_code")).data.map((p) => p.employee_code));
writeFileSync("E:/Rado/radoflow/backups/cleanup-before-2026-11-29.json", JSON.stringify(profiles.filter((p) => true), null, 1));

// ---- remove: everyone in the image except Bilal 14 and Saqlain 135 (moved) ----
const REMOVE = { 150: "ABDULLAH JAMALI", 246: "ABDUL MAJEED", 208: "BILAL", 173: "M SADIQ", 115: "ASIF HAMEED", 15: "TAHIR", 13: "ABBAS", 206: "SULTAN", 377: "SABAR KHAN", 144: "ASHSEN", 205: "Ameen", 175: "M IMTIYAZ", 275: "SHEHZAD", 317: "IYAZ ALI", 186: "AKBAR ALI", 136: "SANA ULLAH", 293: "MUNIR AHMED", 338: "M REHAN", 383: "YOUSAF", 433: "M ZUZBAIR" };
for (const [pin, name] of Object.entries(REMOVE)) {
  const p = profiles.find((x) => x.device_pin === pin);
  if (!p || letters(p.full_name) !== letters(name)) { log.failures.push(`${pin}: expected ${name}, found ${p?.full_name}`); continue; }
  let code = `OLD-${letters(p.full_name)}`;
  for (let s = "B"; used.has(code); s = String.fromCharCode(s.charCodeAt(0) + 1)) code = `OLD-${letters(p.full_name)}${s}`;
  used.add(code);
  const { error } = await db.from("profiles").update({ device_pin: null, employee_code: code, status: "terminated", left_on: TODAY }).eq("id", p.id);
  if (error) log.failures.push(`${pin} ${p.full_name}: ${error.message}`); else log.removed.push({ pin, name: p.full_name, designation: p.designation, salary: p.monthly_salary });
}

// ---- name corrections, with the sheet's pay details ----
const { people } = readWorkers("C:/Users/Track Computers/Downloads/WORKERS LIST 28.11.26.xlsx");
const depts = (await db.from("departments").select("id,name")).data;
const dkey = (s) => String(s).toUpperCase().replace(/^\d+\s*-\s*/, "").replace(/\s+/g, " ").trim();
const ALIAS = { ADMINISTRAION: "ADMIN", ACCOUNT: "ACCOUNTS", "WORK SHOP": "WORKSHOP", "JIGER DRAWING": "JIGGER DRAWING" };
const dept = (n) => depts.find((d) => dkey(d.name) === (ALIAS[dkey(n)] ?? dkey(n)));
const FIX = { 164: ["Faiq Khan", "FAIZ"], 305: ["Qamar Abbas", "QAMAR ABBAS"], 319: ["Abdul Rahman", "ABDUL REHMAN"], 349: ["Haseeb Aziz", "AZIZ"], 350: ["Azeem Khan", "AZEEM"], 376: ["Babar Khan", "HAMID"], 382: ["M Sahfeeq", "Shafaqat"], 477: ["Moazzam", "Mahar ullah"], 447: ["Haseeb Ahmad", "Haseeb Ahmad"] };
for (const [pin, [name, was]] of Object.entries(FIX)) {
  const p = profiles.find((x) => x.device_pin === pin);
  if (!p || letters(p.full_name) !== letters(was)) { log.failures.push(`${pin}: expected ${was}, found ${p?.full_name}`); continue; }
  const row = people.find((r) => r.roll === pin);
  const want = { full_name: name, requires_attendance: true };
  if (pin !== "447" && row) {   // 447's pay change is held for the office to confirm
    if (row.salary !== null && Number(p.monthly_salary) !== row.salary && p.pay_class === "monthly") want.monthly_salary = row.salary;
    if (row.designation && row.designation.trim().toUpperCase() !== String(p.designation ?? "").toUpperCase()) want.designation = row.designation.trim();
    const d = dept(row.department); if (d && d.id !== p.department_id) want.department_id = d.id;
  }
  const before = Object.fromEntries(Object.keys(want).map((k) => [k, p[k]]));
  const { error } = await db.from("profiles").update(want).eq("id", p.id);
  if (error) log.failures.push(`${pin}: ${error.message}`); else log.renamed.push({ pin, was: p.full_name, name, want, before, sheet: row ? `${row.name} ${row.designation} ${row.salary}` : null });
}
writeFileSync("E:/Rado/radoflow/backups/cleanup-applied-2026-11-29.json", JSON.stringify(log, null, 1));
console.log(JSON.stringify({ removed: log.removed.length, renamed: log.renamed.length, failures: log.failures }, null, 1));
for (const r of log.renamed) console.log(r.pin, r.was, "->", r.name, JSON.stringify(r.want));
