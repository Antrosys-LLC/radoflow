"use server";

import { revalidatePath } from "next/cache";

import { submitChangeRequest } from "@/lib/approvals/actions";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { todayInPakistan } from "@/lib/time";

/**
 * What a person can ask for from My Record: leave, and a correction to one of
 * their own attendance days. Both are requests, never changes — leave waits
 * for somebody holding the leave approval permissions, a correction waits in
 * the Approvals queue like a supervisor's would.
 *
 * Everything here acts on the signed-in person and nobody else: the profile id
 * is always the session's, never a form field.
 */

export interface RequestResult {
  ok: boolean;
  message: string;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Calendar days from one date to another, both counted. */
function daysInclusive(from: string, to: string): number {
  return (
    Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1
  );
}

export async function requestLeave(_prev: RequestResult, form: FormData): Promise<RequestResult> {
  const session = await requireSession();
  const typeId = String(form.get("leave_type_id") ?? "").trim();
  const from = String(form.get("from_date") ?? "").trim();
  const to = String(form.get("to_date") ?? "").trim() || from;
  const reason = String(form.get("reason") ?? "").trim();

  if (!typeId) return { ok: false, message: "Choose the kind of leave." };
  if (!DATE.test(from) || !DATE.test(to)) return { ok: false, message: "Choose the dates." };
  if (to < from) return { ok: false, message: "The last day cannot be before the first." };
  const days = daysInclusive(from, to);
  if (days > 60) return { ok: false, message: "A request can cover at most 60 days." };
  if (!reason) return { ok: false, message: "Say why you need the leave." };

  const supabase = await createClient();
  const { error } = await supabase.from("leave_requests").insert({
    profile_id: session.userId,
    leave_type_id: typeId,
    from_date: from,
    to_date: to,
    days,
    reason,
  });
  if (error) return { ok: false, message: error.message };

  revalidatePath("/me");
  revalidatePath("/approvals");
  return { ok: true, message: "Leave requested. You will see the decision here." };
}

export async function withdrawLeave(id: string): Promise<RequestResult> {
  const session = await requireSession();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("leave_requests")
    .update({ status: "cancelled" })
    .eq("id", id)
    .eq("profile_id", session.userId)
    .eq("status", "pending")
    .select("id");
  if (error) return { ok: false, message: error.message };
  if (!data || data.length === 0)
    return { ok: false, message: "That request has already been decided." };
  revalidatePath("/me");
  revalidatePath("/approvals");
  return { ok: true, message: "Withdrawn." };
}

/** "HH:MM" on a date, Pakistan time, as an instant. */
function instantFor(workDate: string, time: string): string | null {
  const trimmed = time.trim();
  if (!/^\d{1,2}:\d{2}$/.test(trimmed)) return null;
  const [hour = "0", minute = "0"] = trimmed.split(":");
  const parsed = new Date(`${workDate}T${hour.padStart(2, "0")}:${minute}:00+05:00`);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

/**
 * A correction to one of the person's own days: when they came in, when they
 * left, and why. Queued for approval exactly like a supervisor's correction
 * (`attendance_correction`), so the existing Approvals screen decides it and
 * applying it locks the day against the next recompute.
 *
 * A date with no stored day — the terminal never saw them — has its row made
 * first, as an empty absent day, because a request has to name a row to change.
 * That row says what is already true (no attendance recorded) and the next
 * recompute would make the same one.
 */
export async function requestCorrection(
  _prev: RequestResult,
  form: FormData,
): Promise<RequestResult> {
  const session = await requireSession();
  const workDate = String(form.get("work_date") ?? "").trim();
  const firstIn = String(form.get("first_in") ?? "");
  const lastOut = String(form.get("last_out") ?? "");
  const reason = String(form.get("reason") ?? "").trim();

  if (!DATE.test(workDate)) return { ok: false, message: "Choose the date." };
  if (workDate > todayInPakistan())
    return { ok: false, message: "That date has not happened yet." };
  if (!reason) return { ok: false, message: "Say what is wrong and why." };

  const newIn = firstIn.trim() ? instantFor(workDate, firstIn) : null;
  let newOut = lastOut.trim() ? instantFor(workDate, lastOut) : null;
  // A night shift leaves the next morning: an out time before the in time is tomorrow's.
  if (newIn && newOut && Date.parse(newOut) <= Date.parse(newIn)) {
    newOut = instantFor(nextDay(workDate), lastOut);
  }
  if (firstIn.trim() && !newIn) return { ok: false, message: "Check-in time should be HH:MM." };
  if (lastOut.trim() && !newOut) return { ok: false, message: "Check-out time should be HH:MM." };
  if (!newIn && !newOut)
    return { ok: false, message: "Give the check-in time, the check-out time, or both." };

  const supabase = await createClient();
  const columns = "id, site_id, first_in, last_out, status";
  let { data: day } = await supabase
    .from("attendance_days")
    .select(columns)
    .eq("profile_id", session.userId)
    .eq("work_date", workDate)
    .maybeSingle();

  if (!day) {
    const { data: created, error } = await createServiceClient()
      .from("attendance_days")
      .insert({
        profile_id: session.userId,
        site_id: session.profile.siteId,
        work_date: workDate,
        status: "absent",
      })
      .select(columns)
      .single();
    if (error || !created)
      return { ok: false, message: error?.message ?? "Could not open that day." };
    day = created;
  }

  const first = newIn ?? day.first_in;
  const last = newOut ?? day.last_out;
  if (first && last && Date.parse(last) <= Date.parse(first)) {
    return { ok: false, message: "Check-out has to be after check-in." };
  }
  const hours =
    first && last
      ? Math.round(((Date.parse(last) - Date.parse(first)) / 3_600_000) * 100) / 100
      : 0;

  const result = await submitChangeRequest({
    kind: "attendance_correction",
    entityTable: "attendance_days",
    entityId: day.id,
    payload: {
      first_in: first,
      last_out: last,
      regular_hours: hours,
      status: first && last ? "present" : (day.status ?? "absent"),
      is_manual: true,
      locked: true,
    },
    siteId: day.site_id,
    title: `${session.profile.fullName} — ${workDate}`,
    summary: `Asked by ${session.profile.fullName} · ${reason}`,
    assignedTo: null,
  });
  if (result.ok) revalidatePath("/me");
  return result;
}

function nextDay(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}
