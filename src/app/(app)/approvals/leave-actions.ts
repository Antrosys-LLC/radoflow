"use server";

import { revalidatePath } from "next/cache";

import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

/**
 * Deciding a leave request filed from My Record.
 *
 * Done with the approver's own session, so the row policy (`leave_decide`:
 * leave.approve.all, or leave.approve over one's own reports) is what decides
 * whether they may. Nobody decides their own request, whatever they hold.
 */
export async function decideLeave(
  id: string,
  decision: "approved" | "rejected",
): Promise<{ ok: boolean; message: string }> {
  const session = await requireSession();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("leave_requests")
    .update({
      status: decision,
      decided_by: session.userId,
      decided_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("status", "pending")
    .neq("profile_id", session.userId)
    .select("id");

  if (error) return { ok: false, message: error.message };
  if (!data || data.length === 0) {
    return { ok: false, message: "That request is decided already, or not yours to decide." };
  }
  revalidatePath("/approvals");
  revalidatePath("/me");
  return { ok: true, message: decision === "approved" ? "Leave approved." : "Leave refused." };
}
