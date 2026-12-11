"use client";

import { useTransition } from "react";
import { toast } from "sonner";

import { Latin } from "@/components/latin";

import { decideLeave } from "./leave-actions";

export interface LeaveView {
  id: string;
  name: string;
  type: string;
  from: string;
  to: string;
  days: number;
  reason: string | null;
}

/** Leave waiting on this approver, with a decision on each. */
export function LeaveQueue({ requests }: { requests: LeaveView[] }) {
  const [pending, start] = useTransition();
  if (requests.length === 0) return null;

  const decide = (id: string, decision: "approved" | "rejected") =>
    start(async () => {
      const result = await decideLeave(id, decision);
      (result.ok ? toast.success : toast.error)(result.message);
    });

  return (
    <section className="mb-5 rounded-3xl border border-border bg-card p-4 sm:p-6">
      <h2 className="mb-3 text-lg font-semibold text-foreground">Leave requests</h2>
      <ul className="space-y-2">
        {requests.map((r) => (
          <li
            key={r.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border px-3 py-2 text-sm"
          >
            <div>
              <p className="font-semibold">
                <Latin>{r.name}</Latin> · {r.type} ·{" "}
                <Latin>
                  {r.from}
                  {r.to !== r.from ? ` – ${r.to}` : ""} ({r.days} days)
                </Latin>
              </p>
              {r.reason && <p className="text-xs text-muted-foreground">{r.reason}</p>}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={pending}
                onClick={() => decide(r.id, "approved")}
                className="rounded-xl bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-60"
              >
                Approve
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => decide(r.id, "rejected")}
                className="rounded-xl bg-secondary px-3 py-1.5 text-xs font-semibold text-foreground disabled:opacity-60"
              >
                Refuse
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
