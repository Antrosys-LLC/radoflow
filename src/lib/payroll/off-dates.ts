import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { selectAllInBatches } from "@/lib/supabase/in-batches";

/**
 * Each paid-days-off person's calendar off dates from `from` to `to`.
 *
 * An off day spent at home leaves no attendance row, so the engine cannot find
 * it in attendance; `off_dates()` reads the working calendar instead (person,
 * department, factory day, weekly pattern). Only people with `paid_off_days`
 * are asked about, which is why a run over the whole factory stays cheap.
 */
export async function readOffDates(
  supabase: SupabaseClient<Database>,
  people: readonly { id: string; paid_off_days?: boolean | null }[],
  from: string,
  to: string,
): Promise<Map<string, string[]>> {
  const ids = people.filter((p) => p.paid_off_days).map((p) => p.id);
  const rows = await selectAllInBatches<{ profile_id: string; day: string }>(
    ids,
    (batch, first, last) =>
      supabase
        .rpc("off_dates", { p_profiles: batch, p_from: from, p_to: to })
        .order("profile_id")
        .order("day")
        .range(first, last),
    `Could not read the days off from ${from} to ${to}`,
  );
  const byPerson = new Map<string, string[]>();
  for (const row of rows) {
    const list = byPerson.get(row.profile_id) ?? [];
    list.push(row.day);
    byPerson.set(row.profile_id, list);
  }
  return byPerson;
}

/** Keeps the dates a person was employed: from `salary_from`, before `left_on`. */
export function withinEmployment(
  dates: readonly string[],
  salaryFrom?: string | null,
  leftOn?: string | null,
): string[] {
  return dates.filter((d) => (!salaryFrom || d >= salaryFrom) && (!leftOn || d < leftOn));
}
