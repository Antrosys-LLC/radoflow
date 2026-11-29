/**
 * A day-by-day sheet of what the terminals recorded, per company code: the
 * check-ins, the check-outs, how many of each, and the time between them.
 * Built only from raw terminal punches (source = 'device') — nothing from
 * RadoFlow's computed attendance, manual entries or imports.
 *
 *   JITI_ALIAS='{"@":"E:/Rado/radoflow/src"}' npx jiti scripts/export-terminal-punches.ts 2026-10-01 2026-10-31
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const envFile = new URL("../.env.local", import.meta.url);
if (existsSync(envFile)) process.loadEnvFile(envFile);
const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});
const { buildTablePdf } = await import("@/lib/export/pdf");
const { buildWorkbook } = await import("@/lib/export/xlsx");
const { generatedStamp } = await import("@/lib/export/brand");

const [from, to] = process.argv.slice(2) as [string, string];
// A little slack either side, so a night shift that crosses midnight at either
// end of the month still pairs; days outside the range are dropped below.
const startIso = new Date(new Date(`${from}T00:00:00+05:00`).getTime() - 12 * 3600e3).toISOString();
const endIso = new Date(new Date(`${to}T23:59:59.999+05:00`).getTime() + 16 * 3600e3).toISOString();
const MAX_SHIFT_MS = 16 * 3600e3; // past this an open check-in is a missed check-out

const { data: devices } = await supabase.from("devices").select("id,name,direction");
const deviceById = new Map((devices ?? []).map((d: any) => [d.id, d]));

const punches: any[] = [];
for (let offset = 0; ; offset += 1000) {
  const { data, error } = await supabase
    .from("punches")
    .select("device_id,device_user_id,profile_id,punched_at,direction")
    .eq("source", "device")
    .gte("punched_at", startIso)
    .lte("punched_at", endIso)
    .order("punched_at")
    .range(offset, offset + 999);
  if (error) throw error;
  punches.push(...data);
  if (data.length < 1000) break;
}

const people: any[] = [];
for (let offset = 0; ; offset += 1000) {
  const { data, error } = await supabase
    .from("profiles")
    .select("id,full_name,employee_code,device_pin,departments(name)")
    .range(offset, offset + 999);
  if (error) throw error;
  people.push(...data);
  if (data.length < 1000) break;
}
const byId = new Map(people.map((p) => [p.id, p]));
const byPin = new Map(people.filter((p) => p.device_pin).map((p) => [String(p.device_pin), p]));

/** The company code: the enrolment number. Umar is 10000; the rest are 1–999. */
const codeOf = (p: any): number | null => {
  const n = Number(p?.device_pin ?? p?.employee_code);
  return Number.isInteger(n) && (n === 10000 || (n >= 1 && n <= 999)) ? n : null;
};

const dateF = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit" });
const timeF = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Karachi", hour: "2-digit", minute: "2-digit", hour12: false });
const hm = (mins: number) => `${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, "0")}`;

// Group punches per person (or per unmatched terminal number), oldest first.
type P = { at: number; dir: "in" | "out"; terminal: string };
type Who = { key: string; code: number | null; sent: string; name: string; dept: string };
const groups = new Map<string, { who: Who; list: P[] }>();
let viaLastThree = 0;
for (const p of punches) {
  const dev: any = deviceById.get(p.device_id);
  const dirRaw = dev?.direction === "in" || dev?.direction === "out" ? dev.direction : p.direction;
  if (dirRaw !== "in" && dirRaw !== "out") continue;
  const sent = String(p.device_user_id ?? "");
  let person = p.profile_id ? byId.get(p.profile_id) : undefined;
  if (!person && sent) {
    person = byPin.get(sent);
    // Thousands-range numbers were renumbered to their last three digits.
    if (!person && /^\d{4}$/.test(sent)) {
      person = byPin.get(String(Number(sent.slice(1))));
      if (person) viaLastThree++;
    }
  }
  const code = codeOf(person);
  const who: Who =
    person && code !== null
      ? { key: `c${code}`, code, sent, name: person.full_name, dept: person.departments?.name ?? "—" }
      : { key: `u${sent}`, code: null, sent, name: "—", dept: "—" };
  let g = groups.get(who.key);
  if (!g) groups.set(who.key, (g = { who, list: [] }));
  g.list.push({ at: new Date(p.punched_at).getTime(), dir: dirRaw, terminal: dev?.name ?? "—" });
}

type Day = { who: Who; date: string; ins: string[]; outs: string[]; mins: number };
const days: Day[] = [];
const rangeOk = (date: string) => date >= from && date <= to;

for (const { who, list } of groups.values()) {
  list.sort((a, b) => a.at - b.at);
  const byDate = new Map<string, Day>();
  const dayOf = (date: string) => {
    let d = byDate.get(date);
    if (!d) byDate.set(date, (d = { who, date, ins: [], outs: [], mins: 0 }));
    return d;
  };
  const stamp = (at: number, date: string) => {
    const t = timeF.format(new Date(at));
    return dateF.format(new Date(at)) === date ? t : `${t} (${dateF.format(new Date(at)).slice(5)})`;
  };
  let open: { at: number; date: string } | null = null;
  for (const p of list) {
    const date = dateF.format(new Date(p.at));
    if (p.dir === "in") {
      if (open && p.at - open.at > MAX_SHIFT_MS) open = null; // the earlier in was never closed
      if (!open) open = { at: p.at, date };
      dayOf(open.date).ins.push(stamp(p.at, open.date));
    } else if (open && p.at - open.at <= MAX_SHIFT_MS) {
      const d = dayOf(open.date);
      d.outs.push(stamp(p.at, open.date));
      d.mins += Math.round((p.at - open.at) / 60000);
      open = null;
    } else {
      open = null;
      dayOf(date).outs.push(stamp(p.at, date)); // a check-out with no check-in before it
    }
  }
  for (const d of byDate.values()) if (rangeOk(d.date)) days.push(d);
}

const sortKey = (d: Day) => `${String(d.who.code ?? 99999).padStart(5, "0")}|${d.who.sent}|${d.date}`;
days.sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
const matched = days.filter((d) => d.who.code !== null);
const unmatched = days.filter((d) => d.who.code === null);

const period = `${from} to ${to}`;
const weekday = (date: string) =>
  new Date(`${date}T12:00:00+05:00`).toLocaleDateString("en-GB", { weekday: "long", timeZone: "Asia/Karachi" });
const dayRow = (d: Day) => [
  d.date,
  weekday(d.date),
  d.ins.join(", ") || "—",
  d.outs.join(", ") || "—",
  d.ins.length,
  d.outs.length,
  d.mins ? hm(d.mins) : "—",
];
const sum = (ds: Day[]) => ({
  ins: ds.reduce((n, d) => n + d.ins.length, 0),
  outs: ds.reduce((n, d) => n + d.outs.length, 0),
  mins: ds.reduce((n, d) => n + d.mins, 0),
});

const sheetCols = [
  { header: "Date", width: 12 },
  { header: "Day", width: 11 },
  { header: "Check-ins", width: 24 },
  { header: "Check-outs", width: 24 },
  { header: "No. of check-ins", width: 10, format: "number" as const },
  { header: "No. of check-outs", width: 10, format: "number" as const },
  { header: "Worked time (h:mm)", width: 12 },
];
const sheets: any[] = [
  {
    name: "Daily",
    title: "Terminal Check-ins and Check-outs, day by day",
    subtitle: `${period} · terminal punches only`,
    orientation: "landscape",
    columns: [
      { header: "Code", width: 8, format: "number" as const },
      { header: "Name", width: 26 },
      { header: "Department", width: 20 },
      ...sheetCols,
    ],
    rows: matched.map((d) => [d.who.code, d.who.name, d.who.dept, ...dayRow(d)]),
  },
];
if (unmatched.length) {
  sheets.push({
    name: "No company code",
    title: "Terminal punches with no company code",
    subtitle: `${period} · the number sent by the terminal matches no person`,
    orientation: "landscape",
    columns: [{ header: "Terminal ID", width: 12 }, ...sheetCols],
    rows: unmatched.map((d) => [d.who.sent, ...dayRow(d)]),
  });
}

// PDF: a heading per person, their days under it, and a closing total line.
const pdfRows: any[] = [];
for (let i = 0; i < matched.length; ) {
  const code = matched[i]!.who.code;
  const mine: Day[] = [];
  while (i < matched.length && matched[i]!.who.code === code) mine.push(matched[i++]!);
  const t = sum(mine);
  pdfRows.push({ group: `${code} — ${mine[0]!.who.name} (${mine[0]!.who.dept})` });
  for (const d of mine) pdfRows.push(dayRow(d));
  pdfRows.push({ subtotal: [`${mine.length} days`, "", "", "", t.ins, t.outs, hm(t.mins)] });
}
const all = sum(matched);
const pdf = buildTablePdf({
  title: "Terminal Check-ins and Check-outs, day by day",
  subtitle: `${period} · terminal punches only, by company code`,
  orientation: "landscape",
  columns: [
    { header: "Date", width: 70 },
    { header: "Day", width: 70 },
    { header: "Check-ins", width: 200 },
    { header: "Check-outs", width: 200 },
    { header: "Ins", width: 40, align: "right" },
    { header: "Outs", width: 40, align: "right" },
    { header: "Worked (h:mm)", width: 80, align: "right" },
  ],
  rows: pdfRows,
  highlights: [
    { label: "People", value: String(new Set(matched.map((d) => d.who.code)).size) },
    { label: "Person-days", value: String(matched.length) },
    { label: "Check-ins", value: String(all.ins) },
    { label: "Check-outs", value: String(all.outs) },
  ],
  footer: generatedStamp(),
});

mkdirSync("exports", { recursive: true });
const base = `exports/terminal-daily-by-code-${from}-to-${to}`;
writeFileSync(`${base}.xlsx`, buildWorkbook(sheets));
writeFileSync(`${base}.pdf`, pdf);
console.log(base, { personDays: matched.length, people: new Set(matched.map((d) => d.who.code)).size, ...all, unmatchedDays: unmatched.length, viaLastThree });
