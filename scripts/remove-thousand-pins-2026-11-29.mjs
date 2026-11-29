#!/usr/bin/env node
/** Ends every profile whose terminal number is 2000-6999: records kept, number and code freed. Backup first. */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
for (const l of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split(/\r?\n/)) {
  const i = l.indexOf("="); if (i < 1 || l.startsWith("#")) continue;
  process.env[l.slice(0, i).trim()] ??= l.slice(i + 1).trim().replace(/^["']|["']$/g, "");
}
const APPLY = process.argv.includes("--apply");
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const letters = (s) => String(s ?? "").toUpperCase().replace(/[^A-Z]/g, "") || "X";
const { data: all } = await db.from("profiles").select("*");
const used = new Set(all.map((p) => p.employee_code));
const targets = all.filter((p) => p.device_pin && /^\d+$/.test(p.device_pin) && +p.device_pin >= 2000 && +p.device_pin <= 6999);
console.log(`${targets.length} profiles in 2000-6999 (${targets.filter((p) => p.status !== "suspended").length} not suspended)`);
mkdirSync(new URL("../backups/", import.meta.url), { recursive: true });
if (APPLY) writeFileSync(new URL("../backups/thousand-pins-before-2026-11-29.json", import.meta.url), JSON.stringify(targets));
let n = 0;
for (const p of targets) {
  const { data: last } = await db.from("attendance_days").select("work_date").eq("profile_id", p.id).order("work_date", { ascending: false }).limit(1);
  const left_on = last?.[0]?.work_date ?? p.joined_on ?? "2026-11-29";
  let code = `OLD-${letters(p.full_name)}`;
  for (let c = "B"; used.has(code); c = String.fromCharCode(c.charCodeAt(0) + 1)) code = `OLD-${letters(p.full_name)}${c}`;
  used.add(code);
  if (!APPLY) { n++; continue; }
  const { error } = await db.from("profiles").update({ device_pin: null, employee_code: code, status: "terminated", left_on }).eq("id", p.id);
  if (error) console.log("✗", p.device_pin, p.full_name, error.message); else n++;
}
console.log(APPLY ? `Ended ${n}` : `Dry run: would end ${n}`);
