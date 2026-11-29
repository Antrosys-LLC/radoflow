#!/usr/bin/env node
/**
 * Brings RadoFlow's pay details in line with WORKERS LIST 28.11.26 without
 * touching anybody's name.
 *
 * What it changes, for the people it can match to exactly one profile:
 *   salary, designation, department, and attendance tracking
 *   (everybody is tracked except GM Anwar Sb. and Kashif Javaid).
 *
 * What it never does:
 *   - rename anyone ("Muhammad Nasir" stays that, though the sheet says M NASIR)
 *   - terminate, suspend or delete anyone absent from the sheet
 *   - add a person who is not enrolled on a terminal
 *   - give a second person a number that already has a holder: where the sheet
 *     lists two names against one number, the row that matches the holder's name
 *     is the person; the other row is reported and left out
 *   - guess when a number's holder and the sheet's name do not look like the
 *     same person: those are reported as conflicts and left untouched
 *
 * A contract firm is billed from its department, not per person; the sheet's
 * firm rows are only checked against departments.contract_amount.
 *
 *   node scripts/apply-workers-list-2026-11-28.mjs "WORKERS LIST 28.11.26.xlsx"           # dry run
 *   node scripts/apply-workers-list-2026-11-28.mjs "WORKERS LIST 28.11.26.xlsx" --apply
 *
 * Writes backups/ (profiles before) and exports/workers-list-changes-<date>.json.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

import { readWorkers } from "./lib/read-workers-xlsx.mjs";

for (const line of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split(/\r?\n/)) {
  const at = line.indexOf("=");
  if (at < 1 || line.trim().startsWith("#")) continue;
  const key = line.slice(0, at).trim();
  if (!process.env[key]) process.env[key] = line.slice(at + 1).trim().replace(/^["']|["']$/g, "");
}

const APPLY = process.argv.includes("--apply");
const path = process.argv.slice(2).find((a) => !a.startsWith("--"));
if (!path) {
  console.error('Usage: node scripts/apply-workers-list-2026-11-28.mjs "WORKERS LIST.xlsx" [--apply]');
  process.exit(1);
}

/** Not tracked: pay is fixed whatever they punch. */
const UNTRACKED = [
  { pin: "29", why: "GM Anwar Sb." },
  { pin: "27", why: "Kashif Javaid (broker)" },
];

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});
async function all(table, select) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from(table).select(select).range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...data);
    if (data.length < 1000) break;
  }
  return rows;
}

// ---- name comparison ---------------------------------------------------------
const lev = (a, b) => {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
};
const ratio = (a, b) => (a || b ? 1 - lev(a, b) / Math.max(a.length, b.length) : 1);
const LEAD = new Set(["m", "md", "muhammad", "mohammad", "mohammed", "muhammed", "mohd"]);
const tokens = (s) =>
  String(s ?? "")
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t && !LEAD.has(t));
const squash = (s) => tokens(s).join("");
/** First letter, then consonants, doubles collapsed: "Yaseen" and "Yasine" are both "ysn". */
const skeleton = (t) => t[0] + t.slice(1).replace(/[aeiouy]/g, "").replace(/(.)\1+/g, "$1");
const sameToken = (a, b) => a === b || ratio(a, b) >= 0.8 || (a.length >= 3 && b.length >= 3 && skeleton(a) === skeleton(b));
/** The same person written two ways: fuller, shorter, or spelt differently. */
function compatible(a, b) {
  const A = tokens(a);
  const B = tokens(b);
  if (!A.length || !B.length) return false;
  const [small, big] = A.length <= B.length ? [A, B] : [B, A];
  if (small.every((t) => big.some((u) => sameToken(t, u)))) return true;
  const [x, y] = [squash(a), squash(b)];
  if (Math.min(x.length, y.length) >= 4 && (x.startsWith(y) || y.startsWith(x))) return true;
  return ratio(x, y) >= 0.8;
}
const exactName = (a, b) => squash(a) === squash(b);

const ALIASES = { ADMINISTRAION: "ADMIN", ACCOUNT: "ACCOUNTS", "WORK SHOP": "WORKSHOP", "JIGER DRAWING": "JIGGER DRAWING", "KARA DRAWING": "KARA DRAWING" };
const deptKey = (s) => {
  const k = String(s).toUpperCase().replace(/^\d+\s*-\s*/, "").replace(/\s+/g, " ").trim();
  return ALIASES[k] ?? k;
};
const desigKey = (s) => String(s ?? "").toUpperCase().replace(/\s+/g, " ").replace(/[.\s]+$/, "").trim();

// ---- read --------------------------------------------------------------------
const { people: sheetPeople } = readWorkers(path);
const departments = await all("departments", "id, name, contract_amount");
const deptByKey = new Map(departments.map((d) => [deptKey(d.name), d]));
const deptName = new Map(departments.map((d) => [d.id, d.name]));
const profiles = await all(
  "profiles",
  "id, employee_code, device_pin, full_name, status, designation, department_id, pay_class, monthly_salary, requires_attendance, flexible_hours, payroll_exempt, worker_type",
);
const inventory = await all("device_inventory", "device_id, pin, record_type, command_body");
const onTerminal = new Map();
for (const r of inventory) if (r.record_type === "user") onTerminal.set(r.pin, r);

const active = profiles.filter((p) => p.status === "active");
const holderOf = (pin) => active.filter((p) => p.device_pin === pin);

// ---- classify sheet rows -----------------------------------------------------
const report = { changed: [], unchanged: [], conflicts: [], skippedSecondRow: [], notAdded: [], added: [], notOnList: [], notMatched: [], firms: [], notes: [] };
const rollOf = (r) => (/^[1-9]\d{0,8}$/.test(String(r.roll)) ? String(Number(r.roll)) : null);

const rows = sheetPeople.map((r) => ({ ...r, deptRow: deptByKey.get(deptKey(r.department)) }));
for (const r of rows) if (!r.deptRow) report.notes.push(`Department "${r.department}" is not in RadoFlow (${r.name})`);

// House rent is the same person's extra, added to their salary.
const rentFor = new Map();
for (const r of rows) {
  if (/house rent/i.test(r.designation ?? "")) rentFor.set(`${deptKey(r.department)}|${r.name}`, r.salary ?? 0);
}
const isRent = (r) => /house rent/i.test(r.designation ?? "");
const isFirm = (r) => !rollOf(r) && !r.designation && !isRent(r);

const claimed = new Set();
const plan = [];

function wantFor(r, p) {
  const want = {};
  const rent = rentFor.get(`${deptKey(r.department)}|${r.name}`) ?? 0;
  const salary = (r.salary ?? 0) + rent;
  if (r.salary !== null && Number(p.monthly_salary) !== salary) {
    if (p.pay_class === "monthly") want.monthly_salary = salary;
    else report.notes.push(`${p.full_name} (${p.device_pin ?? "-"}) is paid ${p.pay_class}; sheet salary ${salary} not applied`);
  }
  if (r.designation && desigKey(r.designation) !== desigKey(p.designation)) want.designation = r.designation.trim();
  if (r.deptRow && r.deptRow.id !== p.department_id) want.department_id = r.deptRow.id;
  const untracked = UNTRACKED.some((u) => u.pin === p.device_pin);
  if (!p.payroll_exempt && p.worker_type !== "contractor") {
    if (untracked && p.requires_attendance !== false) want.requires_attendance = false;
    if (!untracked && p.requires_attendance !== true) want.requires_attendance = true;
  }
  return want;
}
function record(p, r, how, want) {
  claimed.add(p.id);
  const entry = { id: p.id, pin: p.device_pin, name: p.full_name, sheetName: r.name, how, department: deptName.get(p.department_id), want, before: {} };
  for (const k of Object.keys(want)) entry.before[k] = p[k];
  (Object.keys(want).length ? report.changed : report.unchanged).push(entry);
  if (Object.keys(want).length) plan.push(entry);
}

// 1) Rows with a terminal number.
const byRoll = new Map();
for (const r of rows) {
  const roll = rollOf(r);
  if (roll && !isRent(r)) byRoll.set(roll, [...(byRoll.get(roll) ?? []), r]);
}
for (const [roll, group] of byRoll) {
  let holders = holderOf(roll);
  // A profile whose name and code were swapped on import: the name reads as the
  // number and it has no number. The terminal knows who it is.
  const swapped = active.find((p) => !p.device_pin && p.full_name === roll);
  if (holders.length === 0 && swapped && onTerminal.has(roll)) {
    const terminalName = /Name=([^	]*)/.exec(onTerminal.get(roll).command_body ?? "")?.[1]?.trim();
    const r = group[0];
    const want = { ...wantFor(r, swapped), full_name: terminalName || r.name, employee_code: roll, device_pin: roll };
    record(swapped, r, "repaired profile: name held the number", want);
    for (const extra of group.slice(1)) report.skippedSecondRow.push({ roll, row: extra, holder: swapped.full_name, why: "a second name on a number that already has a holder" });
    continue;
  }
  if (holders.length === 0) {
    for (const r of group) {
      if (onTerminal.has(roll)) report.added.push({ roll, row: r, terminalName: /Name=([^\t]*)/.exec(onTerminal.get(roll).command_body ?? "")?.[1] ?? null });
      else report.notAdded.push({ roll, row: r, why: "not enrolled on any terminal" });
    }
    continue;
  }
  if (holders.length > 1) {
    for (const r of group) report.conflicts.push({ roll, row: r, why: `${holders.length} active profiles hold ${roll}` });
    continue;
  }
  const p = holders[0];
  const matching = group.filter((r) => compatible(r.name, p.full_name));
  // Two rows on one number: the one that is the holder's name is the person.
  const best = matching.sort((a, b) => Number(exactName(b.name, p.full_name)) - Number(exactName(a.name, p.full_name)))[0];
  if (!best) {
    for (const r of group) report.conflicts.push({ roll, row: r, holder: p.full_name, why: "sheet name and the number's holder do not look like the same person" });
    continue;
  }
  record(p, best, exactName(best.name, p.full_name) ? "number + name" : "number + similar name", wantFor(best, p));
  for (const r of group) if (r !== best) report.skippedSecondRow.push({ roll, row: r, holder: p.full_name, why: "a second name on a number that already has a holder" });
}

// 2) Rows with no terminal number: matched by name only.
for (const r of rows) {
  if (rollOf(r) || isRent(r)) continue;
  if (isFirm(r)) {
    report.firms.push(r);
    continue;
  }
  const c = active.filter((p) => !claimed.has(p.id) && compatible(r.name, p.full_name));
  const sameDept = c.filter((p) => p.department_id === r.deptRow?.id);
  const pool = sameDept.length ? sameDept : c;
  if (pool.length === 1) record(pool[0], r, "name only (no number on the sheet)", wantFor(r, pool[0]));
  else report.notMatched.push({ row: r, candidates: pool.map((p) => `${p.full_name} (${p.device_pin ?? "no number"})`) });
}

// 3) Active people the sheet does not mention.
for (const p of active) {
  if (claimed.has(p.id) || /^CARD \d+$/.test(p.full_name) || p.device_pin === "10000" || p.payroll_exempt) continue;
  report.notOnList.push({ pin: p.device_pin, name: p.full_name, designation: p.designation, salary: p.monthly_salary, department: deptName.get(p.department_id) });
}

// 4) Contract firms.
const firmTotals = new Map();
for (const r of report.firms) {
  const key = deptKey(r.department);
  firmTotals.set(key, (firmTotals.get(key) ?? 0) + (r.salary ?? 0));
}
report.firmCheck = [...firmTotals].map(([k, total]) => {
  const d = deptByKey.get(k);
  return { department: d?.name ?? k, sheet: total, system: d?.contract_amount ?? null, same: d ? Number(d.contract_amount) === total : false };
});

// ---- print -------------------------------------------------------------------
const money = (n) => Number(n).toLocaleString("en-PK");
console.log(`Sheet rows: ${rows.length}.  Matched: ${report.changed.length + report.unchanged.length} (${report.changed.length} change, ${report.unchanged.length} already right).`);
console.log(`Conflicts: ${report.conflicts.length}.  Second names on a held number: ${report.skippedSecondRow.length}.  Would add: ${report.added.length}.  Not added: ${report.notAdded.length}.  Not matched: ${report.notMatched.length}.  Active but not on sheet: ${report.notOnList.length}.`);
const tally = {};
for (const e of plan) for (const k of Object.keys(e.want)) tally[k] = (tally[k] ?? 0) + 1;
console.log("Fields changing:", tally);
console.log("\nCONFLICTS (left untouched):");
for (const c of report.conflicts) console.log(`  ${c.roll}: sheet "${c.row.name}" vs ${c.holder ?? "?"} — ${c.why}`);
console.log("\nSECOND NAME ON A HELD NUMBER (not added):");
for (const c of report.skippedSecondRow) console.log(`  ${c.roll}: "${c.row.name}" (${c.row.designation}, ${c.row.salary}) — number belongs to ${c.holder}`);
console.log("\nWOULD ADD (enrolled on a terminal, missing from RadoFlow):");
for (const a of report.added) console.log(`  ${a.roll}: sheet "${a.row.name}", terminal says "${a.terminalName}"`);
console.log("\nNOT ADDED (not on any terminal):");
for (const a of report.notAdded) console.log(`  ${a.roll}: ${a.row.name}`);
console.log("\nNOT MATCHED (no number on sheet):");
for (const a of report.notMatched) console.log(`  ${a.row.name} (${a.row.department}) candidates: ${a.candidates.join("; ") || "none"}`);
console.log("\nFIRMS:", JSON.stringify(report.firmCheck));
console.log("\nSIMILAR-NAME MATCHES (kept DB spelling):");
for (const e of [...report.changed, ...report.unchanged].filter((e) => e.how === "number + similar name")) console.log(`  ${e.pin}: DB "${e.name}" / sheet "${e.sheetName}"`);
console.log("\nSAMPLE CHANGES:");
for (const e of plan.slice(0, 40)) console.log(`  ${e.pin ?? "-"} ${e.name}: ${Object.entries(e.want).map(([k, v]) => `${k} ${e.before[k]} -> ${v}`).join(", ")}`);

mkdirSync(new URL("../backups/", import.meta.url), { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
writeFileSync(new URL(`../backups/workers-list-2026-11-28-plan-${stamp}.json`, import.meta.url), JSON.stringify(report, null, 1));

if (!APPLY) {
  console.log("\nDry run. Re-run with --apply to write.");
  process.exit(0);
}

// ---- apply -------------------------------------------------------------------
writeFileSync(new URL(`../backups/profiles-before-workers-list-2026-11-28-${stamp}.json`, import.meta.url), JSON.stringify(profiles, null, 1));
const failures = [];
for (const e of plan) {
  const { error } = await db.from("profiles").update(e.want).eq("id", e.id);
  if (error) failures.push(`${e.name}: ${error.message}`);
}
let created = 0;
for (const a of report.added) {
  const name = (a.terminalName || a.row.name).toUpperCase();
  const { data: auth, error: authError } = await db.auth.admin.createUser({
    email: `${a.roll}@staff.invalid`,
    email_confirm: true,
    user_metadata: { full_name: name },
  });
  if (authError || !auth?.user) {
    failures.push(`add ${a.roll}: ${authError?.message ?? "no auth row"}`);
    continue;
  }
  const dept = deptByKey.get(deptKey(a.row.department));
  const { error } = await db.from("profiles").insert({
    id: auth.user.id,
    employee_code: a.roll,
    full_name: name,
    device_pin: a.roll,
    designation: a.row.designation?.trim() || null,
    department_id: dept?.id ?? null,
    pay_class: "monthly",
    monthly_salary: a.row.salary ?? 0,
    requires_attendance: true,
  });
  if (error) {
    await db.auth.admin.deleteUser(auth.user.id);
    failures.push(`add ${a.roll}: ${error.message}`);
    continue;
  }
  a.created = true;
  created++;
}
writeFileSync(new URL(`../backups/workers-list-2026-11-28-applied-${stamp}.json`, import.meta.url), JSON.stringify({ report, failures }, null, 1));
console.log(`\nUpdated ${plan.length - failures.filter((f) => !f.startsWith("add")).length} people, added ${created}. Failures: ${failures.length}`);
for (const f of failures) console.log(`  ${f}`);
