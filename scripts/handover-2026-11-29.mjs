#!/usr/bin/env node
/** Number handovers from the office's reply: 404 (Aqeel -> Umair Hayat) and 355 (Abdullah -> Hadyat Ullah), both on 2026-11-25. */
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
for (const l of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split(/\r?\n/)) {
  const i = l.indexOf("="); if (i < 1 || l.startsWith("#")) continue;
  process.env[l.slice(0, i).trim()] ??= l.slice(i + 1).trim().replace(/^["']|["']$/g, "");
}
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const DATE = "2026-11-25";
const letters = (s) => s.toUpperCase().replace(/[^A-Z]/g, "");
for (const { pin, oldName, newName } of [
  { pin: "404", oldName: "AQEEL", newName: "UMAIR HAYAT" },
  { pin: "355", oldName: "ABDULLAH", newName: "HADYAT ULLAH" },
]) {
  const { data: rows } = await db.from("profiles").select("*").eq("device_pin", pin).eq("status", "active");
  if (rows?.length !== 1 || letters(rows[0].full_name) !== letters(oldName)) throw new Error(`${pin}: unexpected holder`);
  const old = rows[0];
  const used = new Set((await db.from("profiles").select("employee_code")).data.map((r) => r.employee_code));
  let code = `OLD-${letters(old.full_name)}`;
  for (let c = "B"; used.has(code); c = String.fromCharCode(c.charCodeAt(0) + 1)) code = `OLD-${letters(old.full_name)}${c}`;
  const { error: e1 } = await db.from("profiles").update({ device_pin: null, employee_code: code, status: "terminated", left_on: DATE }).eq("id", old.id);
  if (e1) throw new Error(e1.message);
  const { data: auth, error: ae } = await db.auth.admin.createUser({ email: `${pin}-${Date.now()}@staff.invalid`, email_confirm: true, user_metadata: { full_name: newName } });
  if (ae) throw new Error(ae.message);
  const { error: e2 } = await db.from("profiles").insert({
    id: auth.user.id, employee_code: pin, device_pin: pin, full_name: newName, designation: "HELPER",
    department_id: old.department_id, site_id: old.site_id, pay_class: "monthly", monthly_salary: 25000,
    requires_attendance: true, joined_on: DATE,
  });
  if (e2) { await db.auth.admin.deleteUser(auth.user.id); throw new Error(e2.message); }
  await db.from("profiles").update({ salary_from: DATE }).eq("id", auth.user.id);
  await db.from("device_enrollments").delete().eq("device_user_id", pin);
  console.log(`${pin}: ${old.full_name} ended ${DATE}; ${newName} joined ${DATE} (HELPER 25000)`);
}
