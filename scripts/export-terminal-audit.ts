/**
 * A whole-factory audit of the three terminals, by department: for every
 * person, the name each terminal holds, their company code, how many
 * fingerprints and whether a face each terminal holds. Built from
 * `device_inventory` (what each terminal last reported or confirmed) against the
 * RadoFlow roster, so a person missing from a box, a name that differs, or a
 * finger/face that never reached a terminal shows up as a flagged row.
 *
 *   JITI_ALIAS='{"@":"E:/Rado/radoflow/src"}' npx jiti scripts/export-terminal-audit.ts
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const envFile = new URL("../.env.local", import.meta.url);
if (existsSync(envFile)) process.loadEnvFile(envFile);
const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});
const { buildWorkbook } = await import("@/lib/export/xlsx");
const { generatedStamp } = await import("@/lib/export/brand");

async function all<T>(fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: any }>) {
  const rows: T[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await fetchPage(offset, offset + 999);
    if (error) throw error;
    rows.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  return rows;
}

// ── Terminals, in the order the office reads them: check-in, check-out, kitchen.
const { data: deviceRows, error: devErr } = await supabase.from("devices").select("id,name,direction,purpose");
if (devErr) throw devErr;
const rank = (d: any) => (d.purpose === "canteen" ? 2 : d.direction === "in" ? 0 : 1);
const devices = (deviceRows ?? []).slice().sort((a: any, b: any) => rank(a) - rank(b));
const short = (d: any) => (d.purpose === "canteen" ? "Kitchen" : d.direction === "in" ? "Check-In" : "Check-Out");
const labels = devices.map(short);

// ── RadoFlow roster.
// Only the company codes 1–700 are audited. The four-digit numbers belong to
// people who left and whose number was handed to somebody new; an active person
// who really holds a larger code (the owner's 10000) is kept.
const people = (
  await all<any>((a, b) =>
    supabase
      .from("profiles")
      .select("id,full_name,employee_code,device_pin,status,departments(name)")
      .order("id")
      .range(a, b),
  )
).filter((p) => {
  const n = Number(p.device_pin);
  return !(Number.isFinite(n) && n > 700) || p.status === "active";
});

// ── What each terminal holds. User records carry the name; templates don't need the body.
const userRows = await all<any>((a, b) =>
  supabase
    .from("device_inventory")
    .select("device_id,pin,command_body")
    .eq("record_type", "user")
    .order("device_id")
    .order("pin")
    .range(a, b),
);
const templateRows = await all<any>((a, b) =>
  supabase
    .from("device_inventory")
    .select("device_id,pin,bio_type,finger_index")
    .eq("record_type", "template")
    .order("device_id")
    .order("pin")
    .order("bio_type")
    .order("finger_index")
    .range(a, b),
);

type Held = { name: string; card: string; fingers: Set<number>; face: boolean; palm: boolean };
const held = new Map<string, Held>(); // `${device}|${pin}`
const slot = (d: string, pin: string) => {
  const k = `${d}|${pin}`;
  let h = held.get(k);
  if (!h) held.set(k, (h = { name: "", card: "", fingers: new Set(), face: false, palm: false }));
  return h;
};
let hasUserRecord = new Set<string>();
for (const r of userRows) {
  const m = /\tName=([^\t]*)/.exec(r.command_body) ?? /Name=([^\t]*)/.exec(r.command_body);
  const h = slot(r.device_id, r.pin);
  h.name = (m?.[1] ?? "").trim();
  h.card = (/Card=([^	]*)/.exec(r.command_body)?.[1] ?? "").trim();
  hasUserRecord.add(`${r.device_id}|${r.pin}`);
}
for (const r of templateRows) {
  const h = slot(r.device_id, r.pin);
  if (r.bio_type === 1) h.fingers.add(r.finger_index);
  else if (r.bio_type === 2) h.face = true;
  else if (r.bio_type === 9) h.palm = true;
}

const norm = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
/** Terminals keep 24 characters, so a longer RadoFlow name matches by its first 24. */
const sameName = (terminal: string, full: string) => {
  const a = norm(terminal);
  const b = norm(full);
  return a === b || a === norm(full.slice(0, 24)) || b.startsWith(a) || a.startsWith(b);
};

const pinOf = (p: any): string | null => {
  const v = String(p.device_pin ?? "").trim();
  return v || null;
};

// ── One audit row per person.
type Audit = {
  dept: string;
  code: string;
  pinNum: number;
  name: string;
  status: string;
  names: string[];
  cards: string[];
  fingers: number[];
  fingerIdx: number[][];
  faces: boolean[];
  present: boolean[];
  issues: string[];
  severity: "ok" | "late" | "absent";
};
const audits: Audit[] = [];
const matchedPins = new Set<string>();

for (const p of people) {
  const pin = pinOf(p);
  const active = p.status === "active";
  const a: Audit = {
    dept: p.departments?.name ?? "No department",
    code: pin ?? "—",
    pinNum: pin ? Number(pin) : 1e9,
    name: p.full_name,
    status: p.status ?? "—",
    names: [],
    cards: [],
    fingers: [],
    fingerIdx: [],
    faces: [],
    present: [],
    issues: [],
    severity: "ok",
  };
  if (!pin) {
    // Someone with no terminal number is not expected on any box.
    if (active) a.issues.push("No terminal number");
    for (const _ of devices) {
      a.names.push("—");
      a.cards.push("—");
      a.fingers.push(0);
      a.fingerIdx.push([]);
      a.faces.push(false);
      a.present.push(false);
    }
    if (a.issues.length) a.severity = "late";
    audits.push(a);
    continue;
  }
  devices.forEach((d: any, i) => {
    const key = `${d.id}|${pin}`;
    const h = held.get(key);
    const onBox = hasUserRecord.has(key);
    if (h || onBox) matchedPins.add(`${d.id}|${pin}`);
    a.present.push(onBox);
    a.names.push(onBox ? h!.name || "(blank)" : "NOT ON MACHINE");
    a.cards.push(!onBox ? "—" : h!.card && h!.card !== "0" ? h!.card : "No card");
    const f = h ? [...h.fingers].sort((x, y) => x - y) : [];
    a.fingerIdx.push(f);
    a.fingers.push(f.length);
    a.faces.push(!!h?.face);
    const L = labels[i];
    if (active) {
      if (!onBox) a.issues.push(`Missing on ${L}`);
      else {
        if (!sameName(h!.name, p.full_name)) a.issues.push(`Name differs on ${L}`);
        if (!f.length && !h!.face) a.issues.push(`No fingerprint or face on ${L}`);
        else {
          if (!f.length) a.issues.push(`No fingerprint on ${L}`);
          if (!h!.face) a.issues.push(`No face on ${L}`);
        }
      }
    } else if (onBox) {
      a.issues.push(`${p.status} but still on ${L}`);
    }
  });
  if (active && a.present.some((x) => !x)) a.severity = "absent";
  else if (a.issues.length) a.severity = "late";
  audits.push(a);
}

// ── People on a box but not on any RadoFlow profile.
const profilePins = new Set(people.map(pinOf).filter(Boolean) as string[]);
const strangers = new Map<string, { cards: string[]; names: string[]; fingers: number[]; faces: boolean[]; present: boolean[] }>();
devices.forEach((d: any, i) => {
  for (const [k, h] of held) {
    const [dev, pin] = k.split("|") as [string, string];
    if (dev !== d.id || !/^\d+$/.test(pin) || Number(pin) < 1 || Number(pin) > 700 || profilePins.has(pin) || !hasUserRecord.has(k)) continue;
    let s = strangers.get(pin);
    if (!s) {
      s = {
        names: devices.map(() => "NOT ON MACHINE"),
        cards: devices.map(() => "—"),
        fingers: devices.map(() => 0),
        faces: devices.map(() => false),
        present: devices.map(() => false),
      };
      strangers.set(pin, s);
    }
    s.names[i] = h.name || "(blank)";
    s.cards[i] = h.card && h.card !== "0" ? h.card : "No card";
    s.fingers[i] = h.fingers.size;
    s.faces[i] = h.face;
    s.present[i] = true;
  }
});

// ── Workbook.
const byDept = new Map<string, Audit[]>();
for (const a of audits) (byDept.get(a.dept) ?? byDept.set(a.dept, []).get(a.dept)!).push(a);
const deptNames = [...byDept.keys()].sort((x, y) => x.localeCompare(y));
for (const list of byDept.values()) list.sort((x, y) => x.pinNum - y.pinNum || x.name.localeCompare(y.name));

const yes = (n: boolean) => (n ? "Yes" : "No");
const fingerCell = (a: Audit, i: number) =>
  !a.present[i] ? "—" : a.fingers[i] ? `${a.fingers[i]} (${a.fingerIdx[i]!.join(",")})` : "None";
const faceCell = (a: Audit, i: number) => (!a.present[i] ? "—" : yes(a.faces[i]!));

const perDevice = <T,>(f: (i: number) => T[]) => devices.flatMap((_: any, i: number) => f(i));

const auditColumns = [
  { header: "Company code / terminal ID", width: 11, format: "text" as const },
  { header: "Name in RadoFlow", width: 28 },
  { header: "Status", width: 10 },
  ...labels.map((l) => ({ header: `Name on ${l}`, width: 24 })),
  ...labels.map((l) => ({ header: `Fingerprints on ${l} (count, finger nos.)`, width: 14 })),
  ...labels.map((l) => ({ header: `Face ID on ${l}`, width: 9 })),
  ...labels.map((l) => ({ header: `Card on ${l}`, width: 12, format: "text" as const })),
  { header: "Problems found", width: 52 },
];
const auditRow = (a: Audit) => ({
  tone: a.severity === "ok" ? undefined : a.severity,
  cells: [
    a.code,
    a.name,
    a.status,
    ...a.names,
    ...devices.map((_: any, i: number) => fingerCell(a, i)),
    ...devices.map((_: any, i: number) => faceCell(a, i)),
    ...a.cards,
    a.issues.join("; ") || "OK",
  ],
});

const auditRows: any[] = [];
for (const dept of deptNames) {
  const list = byDept.get(dept)!;
  const bad = list.filter((a) => a.severity !== "ok").length;
  auditRows.push({ group: `${dept} — ${list.length} people${bad ? `, ${bad} to check` : ", all clear"}` });
  for (const a of list) auditRows.push(auditRow(a));
}

const active = audits.filter((a) => a.status === "active");
const summaryRows = deptNames.map((dept) => {
  const list = byDept.get(dept)!;
  const act = list.filter((a) => a.status === "active");
  return [
    dept,
    list.length,
    act.length,
    ...devices.map((_: any, i: number) => act.filter((a) => a.present[i]).length),
    ...devices.map((_: any, i: number) => act.filter((a) => a.present[i] && (a.fingers[i] ?? 0) > 0).length),
    ...devices.map((_: any, i: number) => act.filter((a) => a.present[i] && a.faces[i]).length),
    ...devices.map((_: any, i: number) => act.filter((a) => a.present[i] && a.cards[i] !== "No card").length),
    list.filter((a) => a.severity === "absent").length,
    list.filter((a) => a.severity !== "ok").length,
  ];
});
const totalOf = (col: number) => summaryRows.reduce((n, r) => n + Number(r[col] ?? 0), 0);
const summaryCols = [
  { header: "Department", width: 28 },
  { header: "People in RadoFlow", width: 11, format: "number" as const },
  { header: "Active", width: 9, format: "number" as const },
  ...labels.map((l) => ({ header: `Active on ${l}`, width: 11, format: "number" as const })),
  ...labels.map((l) => ({ header: `With fingerprint on ${l}`, width: 12, format: "number" as const })),
  ...labels.map((l) => ({ header: `With face on ${l}`, width: 11, format: "number" as const })),
  ...labels.map((l) => ({ header: `With card on ${l}`, width: 11, format: "number" as const })),
  { header: "Missing from a machine", width: 12, format: "number" as const },
  { header: "People to check", width: 11, format: "number" as const },
];

const strangerCols = [
  { header: "Terminal ID", width: 11, format: "text" as const },
  ...labels.map((l) => ({ header: `Name on ${l}`, width: 24 })),
  ...labels.map((l) => ({ header: `Fingerprints on ${l}`, width: 12 })),
  ...labels.map((l) => ({ header: `Face ID on ${l}`, width: 9 })),
  ...labels.map((l) => ({ header: `Card on ${l}`, width: 12, format: "text" as const })),
];
const strangerRows = [...strangers.entries()]
  .sort((x, y) => Number(x[0]) - Number(y[0]))
  .map(([pin, s]) => {
    return {
      tone: "absent" as const,
      cells: [
        pin,
        ...s.names,
        ...s.present.map((p, i) => (p ? (s.fingers[i] ? String(s.fingers[i]) : "None") : "—")),
        ...s.present.map((p, i) => (p ? yes(s.faces[i]!) : "—")),
        ...s.cards,
      ],
    };
  });

const stamp = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Karachi", dateStyle: "medium", timeStyle: "short" }).format(new Date());
const sheets: any[] = [
  {
    name: "Summary",
    title: "Terminal Audit — summary by department",
    subtitle: `As reported by the terminals · ${stamp} · fingerprints/faces counted for active staff only`,
    orientation: "landscape",
    columns: summaryCols,
    rows: summaryRows,
    totals: ["Whole factory", audits.length, active.length, ...Array.from({ length: 4 * devices.length + 2 }, (_, i) => totalOf(3 + i))],
  },
  {
    name: "Audit by department",
    title: "Terminal Audit — every person, every machine",
    subtitle: `${stamp} · orange row = missing from a machine · amber row = name, fingerprint or face to check · fingerprint cell shows count and finger numbers`,
    orientation: "landscape",
    columns: auditColumns,
    rows: auditRows,
  },
];
if (strangerRows.length) {
  sheets.push({
    name: "On machine, not in RadoFlow",
    title: "On a terminal but with no RadoFlow person",
    subtitle: "These people punch but cannot be counted until a profile exists for the number",
    orientation: "landscape",
    columns: strangerCols,
    rows: strangerRows,
  });
}
void generatedStamp;

mkdirSync("exports", { recursive: true });
const file = `exports/terminal-audit-${new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date())}-with-cards.xlsx`;
writeFileSync(file, buildWorkbook(sheets));
console.log(file, {
  devices: labels,
  people: audits.length,
  active: active.length,
  missingFromAMachine: audits.filter((a) => a.severity === "absent").length,
  toCheck: audits.filter((a) => a.severity !== "ok").length,
  onMachineNotInRadoFlow: strangerRows.length,
  inventoryRows: { users: userRows.length, templates: templateRows.length },
});
