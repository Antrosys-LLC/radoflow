"use server";

import { canGrantLeadership, LEADERSHIP_ROLES } from "@/lib/auth/antrosys";

import { revalidatePath } from "next/cache";

import { verifyOwnPassword } from "@/lib/auth/reauth";
import { requirePermission, type Session } from "@/lib/auth/session";
import { cnicLoginEmail, formatCnic, isValidCnic } from "@/lib/cnic";
import { endHolder, findHolder, moveRecords } from "@/lib/people/hand-over";
import { trackingFlags } from "@/lib/people/tracking";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";

export interface UserResult {
  ok: boolean;
  message: string;
}

function text(form: FormData, key: string): string {
  return String(form.get(key) ?? "").trim();
}

/**
 * Who holds a code today, so the add form can say so before it is submitted:
 * a code that belongs to somebody is given to a new joiner by resigning them.
 */
export async function codeHolder(code: string): Promise<{ name: string; code: string } | null> {
  await requirePermission("people.manage");
  const trimmed = code.trim();
  if (!trimmed) return null;
  const holder = await findHolder(createServiceClient(), trimmed);
  return holder ? { name: holder.full_name, code: holder.employee_code } : null;
}

/**
 * Creates a login and its employee record together.
 *
 * Uses the admin API rather than public sign-up so the account is confirmed
 * immediately and no invitation email is required — factory staff are enrolled
 * in person, at the office.
 *
 * The employee code doubles as the ZKTeco enrolment id: a trigger creates the
 * terminal mapping automatically, so the number typed into the K50 is the same
 * one the ERP knows.
 *
 * Enrolling someone and deciding what they may do are two different jobs, held
 * by two different capabilities — `setUserRole` has always required
 * `access.manage` to change an existing person's role. The same rule has to
 * apply on the way in: without it, `people.manage` alone could create an
 * account, attach the Admin role to it, and set its password, which is a
 * complete route from "may enrol staff" to superuser. Creating someone with no
 * role at all stays open to `people.manage`, because that is the ordinary case.
 */
export async function createUser(_prev: UserResult, form: FormData): Promise<UserResult> {
  const session = await requirePermission("people.manage");

  const cnic = formatCnic(text(form, "cnic"));
  const password = text(form, "password");
  const fullName = text(form, "full_name");
  const employeeCode = text(form, "employee_code");
  const roleId = text(form, "role_id");
  const siteId = text(form, "site_id");

  if (!fullName || !employeeCode || !cnic) {
    return { ok: false, message: "Name, employee code and CNIC are required." };
  }
  if (!isValidCnic(cnic)) {
    return { ok: false, message: "A CNIC is 13 digits — XXXXX-XXXXXXX-X." };
  }
  if (password.length < 8) {
    return { ok: false, message: "The password must be at least 8 characters." };
  }

  /*
   * Refused before the login is created, not after: a half-made account that
   * exists but was never given the role the operator asked for is worse than
   * a plain refusal, because nothing on the screen would say so.
   */
  if (roleId && !session.isSuperuser && !session.permissions.has("access.manage")) {
    return {
      ok: false,
      message:
        "You can add people but not decide what they may do. Create them with no role, then ask someone who manages access to assign one.",
    };
  }

  // The CNIC is what the person types to sign in. Auth still needs an address,
  // so an optional real email is kept for correspondence while the derived one
  // carries the login.
  const contactEmail = text(form, "email").toLowerCase();
  const email = contactEmail || cnicLoginEmail(cnic);

  const admin = createServiceClient();

  /*
   * A code somebody already holds can be given to a new joiner, with the date
   * they joined: the holder resigned that day. Everything the number recorded
   * before the date stays with them. Without a date it is refused, because
   * "who has it from when" is the one thing nobody can guess.
   */
  const joinedOn = /^\d{4}-\d{2}-\d{2}$/.test(text(form, "joined_on")) ? text(form, "joined_on") : "";
  const holder = await findHolder(admin, employeeCode);
  if (holder && !joinedOn) {
    return {
      ok: false,
      message: `${employeeCode} belongs to ${holder.full_name}. To give it to a new joiner, enter the date they joined: everything up to that date stays with ${holder.full_name}.`,
    };
  }
  if (holder) {
    const failure = await endHolder(admin, holder, joinedOn);
    if (failure) return { ok: false, message: failure };
  }

  const { data: created, error: authError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });

  if (authError || !created.user) {
    return { ok: false, message: authError?.message ?? "Could not create the login." };
  }

  const payClass = (text(form, "pay_class") || "hourly") as "monthly" | "hourly";

  const { error: profileError } = await admin.from("profiles").insert({
    id: created.user.id,
    employee_code: employeeCode,
    ...(joinedOn ? { joined_on: joinedOn } : {}),
    full_name: fullName,
    cnic,
    email: contactEmail || null,
    phone: text(form, "phone") || null,
    site_id: siteId || null,
    department_id: text(form, "department_id") || null,
    shift_id: text(form, "shift_id") || null,
    designation: text(form, "designation") || null,
    pay_class: payClass,
    monthly_salary: Number(text(form, "monthly_salary") || 0),
    hourly_rate: Number(text(form, "hourly_rate") || 0),
    ...trackingFlags(text(form, "tracking")),
    // An empty shift selection is the no-shift option, and someone with no
    // shift has no in or out time to keep.
    flexible_hours: text(form, "shift_id") === "",
    // Left unset, a trigger fills this from the department's default.
    worker_type: (text(form, "worker_type") || "employee") as "employee" | "contractor",
    duty_hours: Number(text(form, "duty_hours") || 8),
    sunday_policy: (text(form, "sunday_policy") || "off") as "off" | "optional" | "compulsory",
  });

  if (profileError) {
    // Roll the login back so a failed insert cannot strand an orphan account
    // that can sign in but has no employee record.
    await admin.auth.admin.deleteUser(created.user.id);
    if (profileError.code === "23505") {
      // Either unique column can collide, and telling the operator which one
      // saves them re-typing the whole form to find out.
      const field = profileError.message.includes("cnic")
        ? `CNIC ${cnic}`
        : `Employee code ${employeeCode}`;
      return { ok: false, message: `${field} is already in use.` };
    }
    return { ok: false, message: profileError.message };
  }

  // A fixed salary starts on the day the office typed. Separate and fail-soft:
  // on a database without the column the person is still created, and is paid
  // the whole month until the migration is run.
  if (joinedOn) {
    await admin.from("profiles").update({ salary_from: joinedOn } as never).eq("id", created.user.id);
  }

  // The father's name is optional and fail-soft for the same reason: until the
  // migration is run the column is absent, and the person must still be created.
  const fatherName = text(form, "father_name");
  if (fatherName) {
    await admin.from("profiles").update({ father_name: fatherName } as never).eq("id", created.user.id);
  }

  if (holder) {
    await moveRecords(admin, {
      number: holder.device_pin ?? employeeCode.replace(/\D/g, ""),
      oldId: holder.id,
      newId: created.user.id,
      date: joinedOn,
      siteId: siteId || null,
    });
  }

  if (roleId) {
    await admin.from("user_roles").insert({ user_id: created.user.id, role_id: roleId });
  }

  revalidatePath("/admin/users");
  return { ok: true, message: `${fullName} can now sign in with CNIC ${cnic}.` };
}

/**
 * Whether the caller may administer `targetId`'s account.
 *
 * `people.manage` exists so the office can enrol, correct and suspend workers.
 * Two of the things it reaches stop being staff administration when pointed at
 * an administrator:
 *
 *  - setting a password hands the account over — whoever types the new one can
 *    sign in as that person and do everything they can do;
 *  - suspending an account takes it offline, and because a payroll run reads
 *    only `status = 'active'` profiles, drops that person from their own pay.
 *
 * So the question is not "may this person administer staff" — `people.manage`
 * already answered that — but "does reaching this account get them something
 * they do not already hold".
 *
 * The line is drawn at `access.manage`, the capability to grant any other
 * capability to anyone, including oneself. Reaching an account that holds it is
 * not a lateral move into someone else's job; it is a route to every job.
 * Superusers need no separate check because `permissions_of()` resolves them to
 * the whole catalogue, so they hold `access.manage` like everything else — one
 * condition covers both Admin/CEO and any runtime role granted the key.
 *
 * Everything below that line stays open, and has to: the office resetting a
 * loom operator's password is the reason this feature exists, and a clerk does
 * not hold `leave.request` or `dashboard.employee` themselves. Refusing
 * anything the clerk cannot personally do would block the only case that
 * matters while adding nothing — those keys cannot be parlayed into more.
 *
 * Status changes have a second line of defence in the database
 * (`profiles_guard_privileged_status`). Password resets do not and cannot: they
 * go through the GoTrue admin API under the service key, which no policy or
 * trigger ever sees. There, uniquely in this system, this check *is* the
 * protection.
 */
async function mayAdministerAccount(
  session: Session,
  targetId: string,
  /** What is being attempted, for the refusal: "reset its password". */
  act: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  if (session.permissions.has("access.manage")) return { ok: true };

  // Acting on your own account gains you nothing you did not have.
  if (targetId === session.userId) return { ok: true };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("permissions_of", { p_user: targetId });

  /*
   * A failure here refuses rather than waving through. The whole point is to
   * establish that the account is safe to reach, and an unanswered question is
   * not a yes.
   */
  if (error) {
    return { ok: false, message: `Could not check that account's access: ${error.message}` };
  }

  const holdsAccessManage = (data ?? []).some((key) =>
    typeof key === "string"
      ? key === "access.manage"
      : String((key as { permissions_of?: string }).permissions_of) === "access.manage",
  );

  if (holdsAccessManage) {
    return {
      ok: false,
      message: `That account can grant access to anyone, so only someone who manages access may ${act}.`,
    };
  }

  return { ok: true };
}

/**
 * Sets someone's password to a value the administrator chooses.
 *
 * Workers forget passwords and have no mailbox to receive a reset link, so the
 * office sets a new one and tells them in person. The value is written to the
 * auth record and never stored anywhere readable — it is echoed back to the
 * administrator once, in the response, so they can pass it on.
 *
 * Guarded by {@link mayAdministerAccount}: `people.manage` is what lets someone
 * reset a worker's password, not what lets them reset an administrator's.
 */
export async function setUserPassword(
  userId: string,
  password: string,
  confirmPassword = "",
): Promise<UserResult> {
  const session = await requirePermission("people.manage");

  if (!userId) return { ok: false, message: "No user selected." };
  if (password.length < 8) {
    return { ok: false, message: "The password must be at least 8 characters." };
  }

  /*
   * Your own password, to hand over somebody else's account. This is the
   * single most consequential thing on the screen — whoever holds the new
   * password *is* that person to every check the system makes — and it is the
   * action most worth doing from an unattended session.
   */
  const confirmed = await verifyOwnPassword(session.userId, confirmPassword);
  if (!confirmed.ok) return { ok: false, message: confirmed.message };

  const allowed = await mayAdministerAccount(session, userId, "reset its password");
  if (!allowed.ok) return { ok: false, message: allowed.message };

  const admin = createServiceClient();
  const { error } = await admin.auth.admin.updateUserById(userId, { password });

  if (error) return { ok: false, message: error.message };

  revalidatePath("/admin/users");
  return { ok: true, message: `Password set to ${password} — tell them before you close this.` };
}

/**
 * Replaces a person's role.
 *
 * The change takes effect on their next request, not on their next sign-out: a
 * database trigger stamps `profiles.roles_changed_at`, and the session loader
 * refuses any token issued before it. Someone demoted while signed in is sent
 * back to the login box rather than keeping the access they had a minute ago.
 */
export async function setUserRole(_prev: UserResult, form: FormData): Promise<UserResult> {
  const session = await requirePermission("access.manage");

  const userId = text(form, "user_id");
  const roleId = text(form, "role_id");
  if (!userId) return { ok: false, message: "No user selected." };

  const supabase = await createClient();

  /*
   * C-Level, owner and Antrosys are given and taken away by an owner or by
   * Antrosys only — the database holds the same line in a trigger, and this
   * is where the screen gets a sentence instead of a Postgres error.
   */
  if (!canGrantLeadership(session)) {
    const leadership = [...LEADERSHIP_ROLES] as string[];
    const [{ data: target }, { data: current }] = await Promise.all([
      roleId
        ? supabase.from("roles").select("key").eq("id", roleId).maybeSingle()
        : Promise.resolve({ data: null }),
      supabase.from("user_roles").select("roles(key)").eq("user_id", userId),
    ]);
    const holdsLeadership = (current ?? []).some((row) => {
      const role = (row as { roles?: { key?: string } | { key?: string }[] | null }).roles;
      const keys = Array.isArray(role) ? role.map((r) => r.key) : [role?.key];
      return keys.some((key) => leadership.includes(key ?? ""));
    });
    if (holdsLeadership || leadership.includes(target?.key ?? "")) {
      return { ok: false, message: "Only an owner can give or take away C-Level access." };
    }
  }

  const { error: removeError } = await supabase.from("user_roles").delete().eq("user_id", userId);
  if (removeError) return { ok: false, message: removeError.message };

  if (roleId) {
    const { error } = await supabase
      .from("user_roles")
      .insert({ user_id: userId, role_id: roleId });
    if (error) return { ok: false, message: error.message };
  }

  revalidatePath("/admin/users");
  revalidatePath("/admin/roles");
  return { ok: true, message: "Role updated. They must sign in again for it to take effect." };
}

/**
 * Grants or revokes one capability for one person, on top of their role.
 *
 * A deny always beats a role grant, which is how a single person can be shut
 * out of something their role otherwise allows without inventing a new role.
 */
export async function setUserOverride(
  userId: string,
  permissionId: string,
  effect: "grant" | "deny" | "clear",
): Promise<UserResult> {
  const session = await requirePermission("access.manage");

  const supabase = await createClient();

  if (effect === "clear") {
    const { error } = await supabase
      .from("user_permission_overrides")
      .delete()
      .eq("user_id", userId)
      .eq("permission_id", permissionId);
    if (error) return { ok: false, message: error.message };
  } else {
    /*
     * Replace, not upsert.
     *
     * The table is unique on (user, permission, coalesce(site, zero-uuid)) — an
     * expression index, because a plain unique treats two NULL sites as
     * different. PostgREST's on_conflict can only name columns, so it cannot
     * target that index and every save failed with "no unique or exclusion
     * constraint matching the ON CONFLICT specification".
     */
    const { error: removeError } = await supabase
      .from("user_permission_overrides")
      .delete()
      .eq("user_id", userId)
      .eq("permission_id", permissionId)
      .is("site_id", null);
    if (removeError) return { ok: false, message: removeError.message };

    const { error } = await supabase.from("user_permission_overrides").insert({
      user_id: userId,
      permission_id: permissionId,
      effect,
      granted_by: session.userId,
    });
    if (error) return { ok: false, message: error.message };
  }

  revalidatePath("/admin/users");
  return { ok: true, message: "Access updated." };
}

/**
 * Edits the identity/placement fields on an existing profile.
 *
 * Deliberately separate from `createUser` (which also provisions the auth
 * login) and from `updateUserPay` (rates and duty terms) — this is the one
 * place that changes who someone is and where they sit, without touching
 * their money settings or their access.
 */
export async function updateUserProfile(_prev: UserResult, form: FormData): Promise<UserResult> {
  await requirePermission("people.manage");

  const userId = text(form, "user_id");
  if (!userId) return { ok: false, message: "No user selected." };

  const fullName = text(form, "full_name");
  const employeeCode = text(form, "employee_code");
  const cnicRaw = text(form, "cnic");

  if (!fullName || !employeeCode) {
    return { ok: false, message: "Name and employee code are required." };
  }

  const cnic = cnicRaw ? formatCnic(cnicRaw) : null;
  if (cnic && !isValidCnic(cnic)) {
    return { ok: false, message: "A CNIC is 13 digits — XXXXX-XXXXXXX-X." };
  }

  const shiftId = text(form, "shift_id");

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({
      full_name: fullName,
      employee_code: employeeCode,
      cnic,
      email: text(form, "email").toLowerCase() || null,
      phone: text(form, "phone") || null,
      designation: text(form, "designation") || null,
      site_id: text(form, "site_id") || null,
      department_id: text(form, "department_id") || null,
      shift_id: shiftId || null,
      /*
       * An empty shift selection is the no-shift option, and someone with no
       * shift has no in or out time to keep — so this still forces flexible
       * hours on. But picking a shift must NOT force it back off: someone can
       * be on a shift for the roster while flexible_hours stays true, e.g. a
       * fitter who is on nights but never marked late for arriving at ten
       * (see src/lib/devices/ingest.ts). Omitting the key when a shift is
       * chosen leaves whatever value that arrangement already set, instead of
       * this unrelated save silently flipping it back to enforced.
       */
      ...(shiftId === "" ? { flexible_hours: true } : {}),
    })
    .eq("id", userId);

  if (error) {
    if (error.code === "23505") {
      const field = error.message.includes("cnic")
        ? `CNIC ${cnic}`
        : `Employee code ${employeeCode}`;
      return { ok: false, message: `${field} is already in use by someone else.` };
    }
    return { ok: false, message: error.message };
  }

  revalidatePath("/admin/users");
  return { ok: true, message: `${fullName}'s profile updated.` };
}

/**
 * Suspends an account, or brings a suspended one back.
 *
 * Guarded by {@link mayAdministerAccount} for the same reason the password
 * reset is: suspension is not only a lockout. A payroll run reads profiles with
 * `status = 'active'`, so suspending someone also removes them from their own
 * pay — and pointed at the CEO by a clerk holding nothing but `people.manage`,
 * that is neither staff administration nor anything the office intended to
 * authorise.
 *
 * The database refuses this too, via `profiles_guard_privileged_status`. The
 * check here exists so the refusal arrives as a sentence someone can act on
 * rather than a raw Postgres error.
 */
/**
 * Locks or unlocks an account.
 *
 * Takes the acting person's own password, every time. Suspending somebody
 * takes them off the floor and off the payroll, and the accounts that can do
 * it are the ones most likely to be left signed in on a shared office
 * machine — a session cookie proves somebody signed in this morning, not that
 * they meant to do this now.
 */
export async function setUserStatus(
  userId: string,
  status: "active" | "suspended",
  confirmPassword = "",
): Promise<UserResult> {
  const session = await requirePermission("people.manage");

  if (!userId) return { ok: false, message: "No user selected." };

  const confirmed = await verifyOwnPassword(session.userId, confirmPassword);
  if (!confirmed.ok) return { ok: false, message: confirmed.message };

  const act = status === "active" ? "reactivate it" : "suspend it";
  const allowed = await mayAdministerAccount(session, userId, act);
  if (!allowed.ok) return { ok: false, message: allowed.message };

  const supabase = await createClient();

  /*
   * `.select()` so a row the policy filtered out is not reported as a change.
   * An UPDATE refused by a USING clause matches nothing and raises nothing,
   * which would otherwise leave an operator certain they had suspended
   * somebody who is still able to sign in.
   */
  const { data, error } = await supabase
    .from("profiles")
    .update({ status })
    .eq("id", userId)
    .select("id");

  if (error) return { ok: false, message: error.message };
  if (!data || data.length === 0) {
    return { ok: false, message: "Nothing changed — that account is not yours to administer." };
  }

  revalidatePath("/admin/users");
  return { ok: true, message: status === "active" ? "Account reactivated." : "Account suspended." };
}

/**
 * Records that somebody resigned, from a given date.
 *
 * The date is the first day they are no longer here: what the terminal recorded
 * before it stays theirs and is paid to them, and from it a new joiner may take
 * the same number. Marks them terminated, which withdraws them from the
 * terminals, and keeps their record so the days they worked are still paid in
 * the run that covers them. Needs the acting person's own password, like any
 * change that takes somebody off the floor.
 */
export async function resignUser(
  userId: string,
  leftOn: string,
  confirmPassword = "",
): Promise<UserResult> {
  const session = await requirePermission("people.manage");

  if (!userId) return { ok: false, message: "No user selected." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(leftOn)) {
    return { ok: false, message: "Enter the date they resigned." };
  }

  const confirmed = await verifyOwnPassword(session.userId, confirmPassword);
  if (!confirmed.ok) return { ok: false, message: confirmed.message };

  const allowed = await mayAdministerAccount(session, userId, "record a resignation for it");
  if (!allowed.ok) return { ok: false, message: allowed.message };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .update({ status: "terminated", left_on: leftOn })
    .eq("id", userId)
    .select("id");

  if (error) return { ok: false, message: error.message };
  if (!data || data.length === 0) {
    return { ok: false, message: "Nothing changed — that account is not yours to administer." };
  }

  revalidatePath("/admin/users");
  return { ok: true, message: `Resignation recorded from ${leftOn}.` };
}

/**
 * The same change, to several people at once.
 *
 * The office does this by hand constantly — a whole department moved to a new
 * shift, a season's contractors suspended together — and doing it one card at
 * a time is where mistakes come from: forty repetitions of a small action,
 * with no way to see afterwards which ones took.
 *
 * Deliberately narrow. Placement changes (department, shift) and role
 * assignment are here because they are the ones done in batches; suspending is
 * here too, but carries the same password confirmation a single suspension
 * does. Setting a password is *not* here and will not be: forty accounts
 * cannot share one password, and a bulk version of that would be a way to
 * quietly hand over the factory.
 */
export type BulkAction = "suspend" | "reactivate" | "role" | "department" | "shift";

export async function bulkUpdateUsers(
  userIds: readonly string[],
  action: BulkAction,
  /** The role, department or shift id. Empty means "unassign". */
  value = "",
  confirmPassword = "",
): Promise<UserResult> {
  const session = await requirePermission("people.manage");

  const ids = [...new Set(userIds.filter(Boolean))];
  if (ids.length === 0) return { ok: false, message: "Nobody selected." };

  if (action === "role" && !session.isSuperuser && !session.permissions.has("access.manage")) {
    return {
      ok: false,
      message: "Assigning a role needs the capability to manage access.",
    };
  }

  const supabase = await createClient();

  // Suspending in bulk is still suspending: the same confirmation, once for
  // the batch rather than once per person.
  if (action === "suspend" || action === "reactivate") {
    const confirmed = await verifyOwnPassword(session.userId, confirmPassword);
    if (!confirmed.ok) return { ok: false, message: confirmed.message };

    /*
     * Each account is checked individually rather than the batch being waved
     * through: `mayAdministerAccount` is what stops `people.manage` reaching
     * an administrator, and a bulk path that skipped it would be the way
     * around the single-account rule rather than a convenience over it.
     */
    const status = action === "suspend" ? "suspended" : "active";
    const refused: string[] = [];

    for (const id of ids) {
      const allowed = await mayAdministerAccount(session, id, "change its status");
      if (!allowed.ok) {
        refused.push(id);
        continue;
      }
      await supabase.from("profiles").update({ status }).eq("id", id);
    }

    revalidatePath("/admin/users");

    if (refused.length > 0) {
      return {
        ok: true,
        message: `Changed ${ids.length - refused.length} of ${ids.length}. ${refused.length} are administrator accounts you cannot change.`,
      };
    }
    return { ok: true, message: `Changed ${ids.length} people.` };
  }

  if (action === "role") {
    // Replaced rather than added to: a person has one role on this screen, and
    // leaving the old row behind would silently make it two.
    const { error: cleared } = await supabase.from("user_roles").delete().in("user_id", ids);
    if (cleared) return { ok: false, message: cleared.message };

    if (value) {
      const { error } = await supabase
        .from("user_roles")
        .insert(ids.map((id) => ({ user_id: id, role_id: value })));
      if (error) return { ok: false, message: error.message };
    }

    revalidatePath("/admin/users");
    return {
      ok: true,
      message: `Role set for ${ids.length} people. They will be signed out and must sign in again.`,
    };
  }

  /*
   * Written as two explicit payloads rather than a computed key: the generated
   * types reject a dynamic column name, and spelling both out is also what
   * stops a future third action quietly writing to a column nobody checked.
   */
  const payload =
    action === "department" ? { department_id: value || null } : { shift_id: value || null };

  const { data, error } = await supabase
    .from("profiles")
    .update(payload)
    .in("id", ids)
    .select("id");

  if (error) return { ok: false, message: error.message };

  revalidatePath("/admin/users");
  return { ok: true, message: `Changed ${data?.length ?? 0} people.` };
}
