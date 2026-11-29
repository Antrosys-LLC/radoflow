/**
 * Attaches terminal punches sent under a thousands-range number (2002, 3180,
 * 4005…) to the person whose enrolment number is its last three digits, then
 * rebuilds the attendance days behind them.
 *
 * The factory renumbered those people to 1–999. Until the terminals caught up
 * (last stray punches: 5–6 Oct) they kept sending 2002 for 002, and with no
 * device_enrollments row the punches were stored with no owner — so the person
 * had terminal attendance and no attendance day, and no pay for it.
 *
 * Dry by default. --apply writes a backup of every punch it touches first.
 * Manual and locked days are never overwritten (recomputeAttendanceDay skips them).
 *
 *   JITI_ALIAS='{"@":"E:/Rado/radoflow/src"}' npx jiti scripts/link-thousands-punches.ts 2026-10-01 2026-10-31
 *   ... --apply
 *   ... --revert backups/link-thousands-<stamp>.json
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const envFile = new URL("../.env.local", import.meta.url);
if (existsSync(envFile)) process.loadEnvFile(envFile);
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const revertAt = args.indexOf("--revert");
const dates = args.filter((a) => /^\d{4}-\d{2}-\d{2}$/.test(a));
const from = dates[0] ?? "2026-10-01";
const to = dates[1] ?? "2026-10-31";

async function all<T>(q: () => any): Promise<T[]> {
  const out: T[] = [];
  for (let o = 0; ; o += 1000) {
    const { data, error } = await q().range(o, o + 999);
    if (error) throw error;
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}

if (revertAt >= 0) {
  const rows: { id: string }[] = JSON.parse(readFileSync(args[revertAt + 1]!, "utf8"));
  for (let i = 0; i < rows.length; i += 200) {
    const ids = rows.slice(i, i + 200).map((r) => r.id);
    const { error } = await db.from("punches").update({ profile_id: null }).in("id", ids);
    if (error) throw error;
  }
  console.log(`Unlinked ${rows.length} punches. Re-run recompute-days for the affected days if needed.`);
  process.exit(0);
}

const profiles = await all<any>(() => db.from("profiles").select("id,full_name,device_pin,status,site_id,left_on").order("id"));
const byPin = new Map(profiles.filter((p) => p.device_pin).map((p) => [String(p.device_pin), p]));

const unlinked = await all<any>(() =>
  db
    .from("punches")
    .select("id,device_user_id,punched_at,work_date")
    .is("profile_id", null)
    .eq("source", "device")
    .gte("work_date", from)
    .lte("work_date", to)
    .order("id"),
);

const plan: { id: string; profile: any; work_date: string; sent: string }[] = [];
const skipped = new Map<string, number>();
for (const p of unlinked) {
  const sent = String(p.device_user_id ?? "");
  const person = /^\d{4}$/.test(sent) ? byPin.get(String(Number(sent.slice(1)))) : undefined;
  if (!person || person.status === "suspended") {
    skipped.set(sent, (skipped.get(sent) ?? 0) + 1);
    continue;
  }
  plan.push({ id: p.id, profile: person, work_date: p.work_date, sent });
}

const pairs = new Map<string, { profile: any; work_date: string }>();
for (const x of plan) pairs.set(`${x.profile.id}:${x.work_date}`, { profile: x.profile, work_date: x.work_date });

const existing = await all<any>(() =>
  db.from("attendance_days").select("profile_id,work_date,is_manual,locked").gte("work_date", from).lte("work_date", to).order("id"),
);
const have = new Map(existing.map((d) => [`${d.profile_id}:${d.work_date}`, d]));
let fresh = 0, rebuild = 0, protectedDays = 0;
for (const k of pairs.keys()) {
  const d = have.get(k);
  if (!d) fresh++;
  else if (d.is_manual || d.locked) protectedDays++;
  else rebuild++;
}
const people = new Set(plan.map((x) => x.profile.id));
console.log(`${from}..${to}: ${unlinked.length} unlinked punches`);
console.log(`  would link ${plan.length} punches for ${people.size} people (${[...new Set(plan.map((x) => x.sent))].length} terminal numbers)`);
console.log(`  days: ${fresh} new, ${rebuild} existing rebuilt from punches, ${protectedDays} manual/locked left alone`);
console.log(`  left unlinked (no 4-digit match): ${[...skipped.values()].reduce((a, b) => a + b, 0)} punches, ${skipped.size} numbers`);
const mush = plan.filter((x) => x.profile.device_pin === "2");
console.log(`  MUSHTAQ (2): ${mush.length} punches on ${[...new Set(mush.map((x) => x.work_date))].sort().join(", ")}`);

if (!apply) {
  console.log("Dry run — nothing written. Add --apply.");
  process.exit(0);
}

mkdirSync("backups", { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const backup = `backups/link-thousands-${stamp}.json`;
writeFileSync(backup, JSON.stringify(plan.map((x) => ({ id: x.id, profile_id: x.profile.id, device_user_id: x.sent })), null, 1));
console.log(`Backup: ${backup}`);

const byProfile = new Map<string, string[]>();
for (const x of plan) (byProfile.get(x.profile.id) ?? byProfile.set(x.profile.id, []).get(x.profile.id)!).push(x.id);
for (const [profileId, ids] of byProfile) {
  for (let i = 0; i < ids.length; i += 200) {
    const { error } = await db.from("punches").update({ profile_id: profileId }).in("id", ids.slice(i, i + 200)).is("profile_id", null);
    if (error) throw error;
  }
}
console.log(`Linked ${plan.length} punches.`);

const { recomputeAttendanceDay } = await import("@/lib/devices/ingest");
const queue = [...pairs.values()];
let done = 0;
await Promise.all(
  Array.from({ length: 8 }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      await recomputeAttendanceDay(next.profile.id, next.work_date, next.profile.site_id);
      done++;
    }
  }),
);
console.log(`Rebuilt ${done} days.`);
