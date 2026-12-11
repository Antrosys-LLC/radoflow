"use client";

import { useActionState, useTransition } from "react";

import { useDictionary } from "@/components/language-provider";

import { requestCorrection, requestLeave, withdrawLeave, type RequestResult } from "./actions";

const IDLE: RequestResult = { ok: true, message: "" };

const field =
  "w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none";
const button =
  "rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60";

function Message({ state }: { state: RequestResult }) {
  if (!state.message) return null;
  return (
    <p className={state.ok ? "text-sm text-success" : "text-sm text-destructive"} role="status">
      {state.message}
    </p>
  );
}

export function LeaveForm({
  types,
  today,
}: {
  types: { id: string; name: string }[];
  today: string;
}) {
  const m = useDictionary().myRecord;
  const [state, action, pending] = useActionState(requestLeave, IDLE);

  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2">
      <label className="space-y-1 text-sm">
        <span className="font-medium text-muted-foreground">{m.leaveType}</span>
        <select name="leave_type_id" required className={field} defaultValue={types[0]?.id ?? ""}>
          {types.map((type) => (
            <option key={type.id} value={type.id}>
              {type.name}
            </option>
          ))}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="space-y-1 text-sm">
          <span className="font-medium text-muted-foreground">{m.fromDate}</span>
          <input type="date" name="from_date" required defaultValue={today} className={field} />
        </label>
        <label className="space-y-1 text-sm">
          <span className="font-medium text-muted-foreground">{m.toDate}</span>
          <input type="date" name="to_date" defaultValue={today} className={field} />
        </label>
      </div>
      <label className="space-y-1 text-sm sm:col-span-2">
        <span className="font-medium text-muted-foreground">{m.reason}</span>
        <textarea name="reason" required rows={2} className={field} />
      </label>
      <div className="flex items-center gap-3 sm:col-span-2">
        <button type="submit" disabled={pending || types.length === 0} className={button}>
          {m.sendLeave}
        </button>
        <Message state={state} />
      </div>
    </form>
  );
}

export function CorrectionForm({ today }: { today: string }) {
  const m = useDictionary().myRecord;
  const [state, action, pending] = useActionState(requestCorrection, IDLE);

  return (
    <form action={action} className="grid gap-3 sm:grid-cols-3">
      <label className="space-y-1 text-sm">
        <span className="font-medium text-muted-foreground">{m.date}</span>
        <input
          type="date"
          name="work_date"
          required
          max={today}
          defaultValue={today}
          className={field}
        />
      </label>
      <label className="space-y-1 text-sm">
        <span className="font-medium text-muted-foreground">{m.correctIn}</span>
        <input type="time" name="first_in" className={field} />
      </label>
      <label className="space-y-1 text-sm">
        <span className="font-medium text-muted-foreground">{m.correctOut}</span>
        <input type="time" name="last_out" className={field} />
      </label>
      <label className="space-y-1 text-sm sm:col-span-3">
        <span className="font-medium text-muted-foreground">{m.reason}</span>
        <textarea
          name="reason"
          required
          rows={2}
          placeholder={m.correctionHint}
          className={field}
        />
      </label>
      <div className="flex items-center gap-3 sm:col-span-3">
        <button type="submit" disabled={pending} className={button}>
          {m.sendCorrection}
        </button>
        <Message state={state} />
      </div>
    </form>
  );
}

export function WithdrawLeave({ id }: { id: string }) {
  const m = useDictionary().myRecord;
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => start(async () => void (await withdrawLeave(id)))}
      className="text-xs font-semibold text-destructive hover:underline disabled:opacity-60"
    >
      {m.withdraw}
    </button>
  );
}
