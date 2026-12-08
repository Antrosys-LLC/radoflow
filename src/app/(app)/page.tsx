import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  CalendarClock,
  CircleDot,
  Clock,
  Fingerprint,
  TriangleAlert,
  UserCheck,
  Users,
  Wallet,
} from "lucide-react";

import { ATTENDANCE_REFRESH_SECONDS, AutoRefresh } from "@/components/auto-refresh";
import { DailyHours, VizRoot } from "@/components/charts";
import { Fill } from "@/components/fill";
import { Latin } from "@/components/latin";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Avatar, BarMeter, Card, SectionTitle, StatPill } from "@/components/ui-kit";
import { dailyHourTotals } from "@/lib/attendance/daily-hours";
import {
  liveWorkDate,
  previousDay,
  runningShift,
  type ShiftClock,
} from "@/lib/attendance/shift-now";
import { isDoubleDutyNote } from "@/lib/payroll/hours";
import { DEFAULT_PAY_RULE, type AttendanceDay, type DayType } from "@/lib/payroll/types";
import { isLeadership } from "@/lib/auth/antrosys";
import { requireSession } from "@/lib/auth/session";
import { dictionaryFor } from "@/lib/i18n";
import { selectAllInBatches } from "@/lib/supabase/in-batches";
import { canteenCardDepartmentIds } from "@/lib/people/canteen-cards";
import { createClient } from "@/lib/supabase/server";
import {
  clockTime,
  formatDate,
  formatHours,
  formatPKR,
  formatTime,
  todayInPakistan,
} from "@/lib/time";
import { cn } from "@/lib/utils";

import { CorrectDayButton } from "./attendance/logs/correct-day";
import { PendingApprovalsCard, type PendingApproval } from "./pending-approvals-card";

export const metadata: Metadata = {
  title: { absolute: "Dashboard | Rado Attendance & Payroll" },
  description: "Live headcount, attendance and payroll for Rado Dyeing and Textile.",
};

export const dynamic = "force-dynamic";

/**
 * The landing screen, assembled from whatever the signed-in role may see.
 *
 * Every block is permission-gated rather than role-gated, so a custom role
 * built in the control centre gets a coherent dashboard without any change
 * here. An Employee sees only their own card; the CEO sees all of it.
 */
export default async function DashboardPage() {
  const session = await requireSession();
  const t = dictionaryFor(session.profile.language);
  const supabase = await createClient();
  const can = (p: string) => session.permissions.has(p);

  const seesFloor = can("attendance.view") || can("attendance.view.all");
  const seesPayroll = can("payroll.view");
  const seesDevices = can("devices.view");
  const seesDirectory = can("directory.view");

  // The same test /approvals itself uses, so a card that says "nothing is
  // waiting on you" never disagrees with the screen it points to.
  const canDecideApprovals =
    session.isSuperuser ||
    isLeadership(session) ||
    can("payroll.approve") ||
    can("attendance.approve");
  // Correcting a day straight from the absent list — the live board's own
  // permission check, repeated here rather than shared, because the two
  // screens may one day diverge on who may touch a punch.
  const canCorrectAttendance =
    session.isSuperuser || can("attendance.edit") || can("attendance.edit.all");

  // One instant for the date and the clock below: read apart, a load that
  // straddles midnight pairs yesterday's date with today's time.
  const now = new Date();
  const today = todayInPakistan(now);
  const yesterday = previousDay(today);

  const monthStart = today.slice(0, 7) + "-01";
  const canSeeEveryone = session.isSuperuser || session.permissions.has("attendance.view.all");

  /*
   * Started here, awaited where the chart needs it.
   *
   * The month's hours and the shift list do not depend on anything the first
   * batch below returns, but they used to wait for it — and for each other —
   * so the dashboard paid for four round trips in a row. Run together, it pays
   * for the slowest.
   */
  const monthPromise = (async () => {
    const staffQuery = supabase
      .from("profiles")
      .select("id, duty_hours, overtime_eligible, sunday_policy")
      .eq("status", "active");

    const { data: chartPeople } = canSeeEveryone
      ? await staffQuery
      : await staffQuery.eq("id", session.userId);

    // Paged: a hundred people over three weeks is past the thousand rows a
    // reply carries, and the chart would quietly lose the end of the month.
    const monthDays = await selectAllInBatches(
      (chartPeople ?? []).map((p) => p.id),
      (ids, first, last) =>
        supabase
          .from("attendance_days")
          .select("profile_id, work_date, day_type, regular_hours, status, hours_are_final, note")
          .in("profile_id", ids)
          .gte("work_date", monthStart)
          .lte("work_date", today)
          .order("profile_id")
          .order("work_date")
          .range(first, last),
      `Could not read attendance for ${monthStart} to ${today}`,
    );

    return { chartPeople, monthDays };
  })();
  const shiftsPromise = Promise.all([
    supabase
      .from("shifts")
      .select("id, code, name, starts_at, ends_at, overtime_until, grace_minutes, is_active")
      .eq("is_active", true)
      .order("sort_order"),
    supabase
      .from("profiles")
      .select("shift_id, flexible_hours")
      .eq("id", session.userId)
      .maybeSingle(),
  ]);

  // If the first batch throws, nobody awaits these; don't let that be unhandled.
  monthPromise.catch(() => undefined);
  shiftsPromise.catch(() => undefined);

  const cardDepartments = await canteenCardDepartmentIds(supabase);

  const [
    liveResult,
    meResult,
    payrollResult,
    devicesResult,
    deptResult,
    headcountResult,
    approvalsResult,
  ] = await Promise.all([
    seesFloor ? supabase.from("live_attendance").select("*") : Promise.resolve({ data: null }),
    // Yesterday too: after midnight a night worker's own day is still last night.
    supabase
      .from("attendance_days")
      .select("work_date, first_in, last_out, regular_hours, minutes_late, is_late, status")
      .eq("profile_id", session.userId)
      .in("work_date", [yesterday, today]),
    seesPayroll
      ? supabase
          .from("payroll_periods")
          .select(
            "id, label, status, total_net, total_gross, total_deductions, total_tax, headcount, period_end",
          )
          .order("period_start", { ascending: false })
          .limit(1)
      : Promise.resolve({ data: null }),
    seesDevices
      ? supabase.from("devices").select("id, name, status, last_seen_at").eq("is_active", true)
      : Promise.resolve({ data: null }),
    seesDirectory
      ? supabase.from("departments").select("id, name")
      : Promise.resolve({ data: null }),
    // Everyone on the books, not only those the floor board tracks.
    seesFloor
      ? supabase
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .eq("status", "active")
          // Kitchen cards are not part of the headcount.
          .or(
            cardDepartments.length
              ? `department_id.is.null,department_id.not.in.(${cardDepartments.join(",")})`
              : "id.not.is.null",
          )
      : Promise.resolve({ count: null }),
    // Only the requests somebody else made: approving your own is refused
    // server-side anyway, and a card that lists what you cannot act on is
    // not the front door this is meant to be.
    canDecideApprovals
      ? supabase
          .from("change_requests")
          .select("id, title, summary, created_at, requested_by")
          .eq("status", "pending")
          .neq("requested_by", session.userId)
          .order("created_at", { ascending: true })
          .limit(50)
      : Promise.resolve({ data: null }),
  ]);

  const live = liveResult.data ?? [];
  const period = payrollResult.data?.[0] ?? null;

  const approvalRows = approvalsResult.data ?? [];
  const { data: requesters } = approvalRows.length
    ? await supabase
        .from("employee_directory")
        .select("id, full_name")
        .in("id", [...new Set(approvalRows.map((r) => r.requested_by))])
    : { data: [] };
  const requesterName = new Map((requesters ?? []).map((p) => [p.id, p.full_name ?? ""]));
  const pendingApprovals: PendingApproval[] = approvalRows.map((row) => ({
    id: row.id,
    title: row.title,
    summary: row.summary,
    createdAt: row.created_at,
    requestedByName: requesterName.get(row.requested_by) ?? "",
  }));

  // Contract firms are billed once and sit inside the run's gross, so the card
  // shows them as the part of the total they are rather than a bare number.
  const contractFirms = period
    ? ((
        await supabase
          .from("payroll_contract_items")
          .select("department_id, amount")
          .eq("period_id", period.id)
      ).data ?? [])
    : [];
  const contractFirmsTotal = contractFirms.reduce((sum, row) => sum + Number(row.amount), 0);
  const devices = devicesResult.data ?? [];
  const departments = deptResult.data ?? [];

  const working = live.filter((p) => p.live_status === "working");
  const missing = live.filter((p) => p.live_status === "missing");
  const lateToday = live.filter((p) => p.is_late);
  // Shift not due yet, or nobody's rostered them on one at all — somebody
  // covering for a colleague, or on the floor before their own shift starts,
  // lives here rather than in "missing", which means a shift already began
  // without them.
  const notDueYet = live.filter(
    (p) => p.live_status === "not_started" || p.live_status === "no_shift",
  );
  const onlineDevices = devices.filter((d) => d.status === "online");

  // Attendance per department, from the same rows the floor board uses.
  const deptName = new Map(departments.map((d) => [d.id, d.name]));
  const byDepartment = new Map<string, { present: number; total: number }>();
  for (const person of live) {
    const key = person.department_id ?? "none";
    const entry = byDepartment.get(key) ?? { present: 0, total: 0 };
    entry.total += 1;
    if (person.live_status === "working" || person.live_status === "finished") entry.present += 1;
    byDepartment.set(key, entry);
  }

  /*
   * Hours per day for the month so far.
   *
   * A manager sees the whole factory and everyone else sees themselves, the
   * same way every other block on this page is gated. Run through the shared
   * helper rather than summing the stored columns, so this chart, the reports
   * screen and the payroll run cannot tell three different stories about the
   * same month.
   */
  const { chartPeople, monthDays } = await monthPromise;

  const monthByPerson = new Map<string, AttendanceDay[]>();
  for (const row of monthDays ?? []) {
    const list = monthByPerson.get(row.profile_id) ?? [];
    list.push({
      workDate: row.work_date,
      dayType: (row.day_type ?? "workday") as DayType,
      hoursWorked: Number(row.regular_hours ?? 0),
      status: (row.status ?? "pending") as AttendanceDay["status"],
      // Without this, a floored day gets rounded a second time here, and this
      // chart stops agreeing with payroll for the same days.
      hoursAreFinal: row.hours_are_final ?? false,
      doubleDuty: isDoubleDutyNote(row.note),
    });
    monthByPerson.set(row.profile_id, list);
  }

  const monthHours = dailyHourTotals(
    (chartPeople ?? []).map((person) => ({
      id: person.id,
      dutyHours: Number(person.duty_hours ?? 8),
      overtimeEligible: person.overtime_eligible,
      sundayPolicy: person.sunday_policy,
    })),
    monthByPerson,
    DEFAULT_PAY_RULE,
  );

  /*
   * The shift the floor is on right now, and how its people came in.
   *
   * Read from the shift roster rather than the live board: the board is
   * today's date, and after midnight the night shift's check-ins belong to
   * yesterday. Someone with no fixed time is counted on the shift but never
   * late — that is what "no fixed time" means.
   */
  const [{ data: shiftRows }, { data: mine }] = await shiftsPromise;

  const shifts: ShiftClock[] = (shiftRows ?? []).map((row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    startsAt: String(row.starts_at),
    endsAt: String(row.ends_at),
    overtimeUntil: row.overtime_until ? String(row.overtime_until) : null,
    graceMinutes: row.grace_minutes ?? 0,
  }));

  const clock = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Karachi",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(now);
  const running = runningShift(shifts, today, clock);
  const myShift = shifts.find((shift) => shift.id === mine?.shift_id) ?? null;

  // The same rule the live board draws, so this card and the board agree.
  const myDays = meResult.data ?? [];
  const myWorkDate = liveWorkDate(
    myShift,
    today,
    clock,
    myDays.map((day) => ({
      workDate: day.work_date,
      firstIn: day.first_in,
      lastOut: day.last_out,
    })),
    now,
  );
  const me = myDays.find((day) => day.work_date === myWorkDate) ?? null;

  let shiftStats: {
    rostered: number;
    checkedIn: number;
    late: number;
    notIn: number;
    checkedOut: number;
    onOvertime: number;
  } | null = null;

  if (seesFloor && running) {
    const { data: rostered } = await supabase
      .from("profiles")
      .select("id, flexible_hours")
      .eq("status", "active")
      .eq("requires_attendance", true)
      .eq("flexible_hours", false)
      .eq("shift_id", running.shift.id);

    const roster = rostered ?? [];
    const shiftDays = await selectAllInBatches<{
      profile_id: string;
      first_in: string | null;
      last_out: string | null;
      is_late: boolean | null;
    }>(
      roster.map((person) => person.id),
      (ids, first, last) =>
        supabase
          .from("attendance_days")
          .select("profile_id, first_in, last_out, is_late")
          .eq("work_date", running.workDate)
          .in("profile_id", ids)
          .order("profile_id")
          .range(first, last),
      `Could not read the shift for ${running.workDate}`,
    ).catch(() => []);

    const dayOf = new Map(shiftDays.map((row) => [row.profile_id, row]));
    const flexible = new Set(roster.filter((p) => p.flexible_hours).map((p) => p.id));
    const pastGrace = running.minutesIn >= running.shift.graceMinutes;

    const stats = {
      rostered: roster.length,
      checkedIn: 0,
      late: 0,
      notIn: 0,
      checkedOut: 0,
      onOvertime: 0,
    };
    for (const person of roster) {
      const row = dayOf.get(person.id);
      if (row?.first_in) {
        stats.checkedIn += 1;
        if (row.is_late && !flexible.has(person.id)) stats.late += 1;
        if (row.last_out) stats.checkedOut += 1;
        else if (running.inOvertime) stats.onOvertime += 1;
      } else if (pastGrace && !flexible.has(person.id)) {
        stats.notIn += 1;
      }
    }
    shiftStats = stats;
  }

  // Role names are data the office typed and render as stored; only the
  // "nobody has given you one" case is interface text.
  const roleLabel = session.roles.map((r) => r.name).join(" · ") || t.common.noRole;
  const firstName = session.profile.fullName.split(" ")[0] ?? session.profile.fullName;

  return (
    <div className="space-y-5 pb-6">
      {/* The floor changes while this page is open; nobody should have to reload. */}
      <AutoRefresh seconds={ATTENDANCE_REFRESH_SECONDS} />

      <div className="rounded-3xl bg-charcoal p-7 text-charcoal-foreground shadow-[0_18px_40px_rgb(0_0_0/0.12)]">
        <p className="text-xs font-semibold uppercase tracking-widest text-primary">
          {roleLabel} · <Latin>{formatDate(today)}</Latin>
        </p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
          <Fill template={t.dashboard.greeting} values={{ name: firstName }} />
        </h1>
        <p className="mt-2 max-w-xl text-sm opacity-70">
          {seesFloor ? t.dashboard.introFloor : t.dashboard.introSelf}
        </p>
      </div>

      {/* Leadership and approvers see this before anything else on the page:
          a pay or attendance change is sitting unapplied until one of them
          acts on it, and a badge tucked in the sidebar is too easy to miss. */}
      {canDecideApprovals ? <PendingApprovalsCard requests={pendingApprovals} /> : null}

      {/* Own status. Everyone has this, including the CEO. */}
      <Card>
        <SectionTitle
          icon={CircleDot}
          title={t.dashboard.youToday}
          subtitle={
            session.profile.requiresAttendance
              ? t.dashboard.fromTerminal
              : t.dashboard.noClockInNeeded
          }
          action={
            session.profile.requiresAttendance ? (
              <span className="rounded-full bg-secondary px-3 py-1.5 text-xs font-bold text-foreground">
                {t.dashboard.yourShift}:{" "}
                {mine?.flexible_hours ? (
                  t.dashboard.flexibleShift
                ) : myShift ? (
                  <Latin>{myShift.name}</Latin>
                ) : (
                  t.dashboard.noShift
                )}
              </span>
            ) : null
          }
        />
        {session.profile.requiresAttendance ? (
          <div className="grid gap-3 sm:grid-cols-4">
            <Fact
              label={t.dashboard.checkedIn}
              value={me?.first_in ? <Latin>{formatTime(me.first_in)}</Latin> : t.dashboard.notYet}
            />
            <Fact
              label={t.dashboard.checkedOut}
              value={me?.last_out ? <Latin>{formatTime(me.last_out)}</Latin> : "—"}
            />
            <Fact
              label={t.dashboard.hoursToday}
              value={<Latin>{formatHours(me?.regular_hours ?? 0)}</Latin>}
            />
            <Fact
              label={t.dashboard.punctuality}
              value={
                me?.is_late ? (
                  <Fill
                    template={t.common.minutesLate}
                    values={{ minutes: me.minutes_late ?? 0 }}
                  />
                ) : me?.first_in ? (
                  t.dashboard.onTime
                ) : (
                  "—"
                )
              }
              {...(me?.is_late
                ? { tone: "warning" as const }
                : me?.first_in
                  ? { tone: "success" as const }
                  : {})}
            />
          </div>
        ) : (
          <p className="rounded-2xl bg-secondary px-4 py-3 text-sm text-muted-foreground">
            {t.dashboard.monthlySalaryNote}
          </p>
        )}
      </Card>

      {seesFloor && running && shiftStats ? (
        <Card>
          <SectionTitle
            icon={CalendarClock}
            title={
              <>
                {t.dashboard.shiftNow}: <Latin>{running.shift.name}</Latin>
              </>
            }
            subtitle={
              <>
                <Fill
                  template={t.dashboard.shiftWindow}
                  values={{
                    start: running.shift.startsAt.slice(0, 5),
                    end: running.shift.endsAt.slice(0, 5),
                    overtime: (running.shift.overtimeUntil ?? running.shift.endsAt).slice(0, 5),
                  }}
                />
                {" · "}
                <Latin>{formatDate(running.workDate)}</Latin>
                {running.inOvertime ? ` · ${t.dashboard.onOvertime}` : ""}
              </>
            }
          />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <Fact label={t.dashboard.rostered} value={<Latin>{shiftStats.rostered}</Latin>} />
            <Fact
              label={t.dashboard.checkedInShift}
              value={<Latin>{shiftStats.checkedIn}</Latin>}
              tone="success"
            />
            <Fact
              label={t.dashboard.lateShift}
              value={<Latin>{shiftStats.late}</Latin>}
              {...(shiftStats.late > 0 ? { tone: "warning" as const } : {})}
            />
            <Fact
              label={t.dashboard.notInShift}
              value={<Latin>{shiftStats.notIn}</Latin>}
              {...(shiftStats.notIn > 0 ? { tone: "warning" as const } : {})}
            />
            <Fact
              label={t.dashboard.checkedOutShift}
              value={<Latin>{shiftStats.checkedOut}</Latin>}
            />
            <Fact label={t.dashboard.onOvertime} value={<Latin>{shiftStats.onOvertime}</Latin>} />
          </div>
        </Card>
      ) : null}

      {seesFloor ? (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatPill
            icon={UserCheck}
            label={t.dashboard.workingNow}
            value={<Latin>{working.length}</Latin>}
            hint={t.dashboard.clockedInNotOut}
            tone="success"
          />
          <StatPill
            icon={TriangleAlert}
            label={t.dashboard.notCheckedIn}
            value={<Latin>{missing.length}</Latin>}
            hint={t.dashboard.shiftStartedWithout}
            tone={missing.length > 0 ? "absent" : "neutral"}
          />
          <StatPill
            icon={Clock}
            label={t.dashboard.lateToday}
            value={<Latin>{lateToday.length}</Latin>}
            hint={t.dashboard.afterGrace}
            tone={lateToday.length > 0 ? "warning" : "neutral"}
          />
          <StatPill
            icon={Users}
            label={t.dashboard.totalStaff}
            value={<Latin>{headcountResult.count ?? live.length}</Latin>}
            hint={t.dashboard.onFloorOfTotal.replace("{count}", String(working.length))}
            tone="primary"
          />
        </div>
      ) : null}

      {/* Pulled out of the department card into its own section, and now an
          accordion rather than always open: the absent list alone can run to
          forty-plus names, and a card that long pushed the chart and the pay
          run off the first screen for everyone, not only the person who
          needed to act on it. A second, separate section sits under it for
          people no shift has started for yet, or who are on no shift at all
          — someone covering for a colleague, or in before their own shift —
          so marking them present never means hunting through "missing",
          which means a shift already began without them. */}
      {seesFloor && (missing.length > 0 || notDueYet.length > 0) ? (
        <Accordion type="multiple" className="space-y-3">
          {missing.length > 0 ? (
            <PeopleAccordionItem
              value="absent"
              icon={TriangleAlert}
              title={t.dashboard.absentTodayTitle}
              subtitle={t.dashboard.absentTodayHint}
              count={missing.length}
              countTone="bg-absent text-white"
            >
              {missing.map((person) => (
                <PersonRow
                  key={person.profile_id}
                  person={person}
                  deptName={deptName}
                  unassignedLabel={t.common.unassigned}
                  today={today}
                  canCorrect={canCorrectAttendance}
                  rowTone="bg-absent-soft/60"
                />
              ))}
            </PeopleAccordionItem>
          ) : null}

          {notDueYet.length > 0 ? (
            <PeopleAccordionItem
              value="not-due"
              icon={Clock}
              title={t.dashboard.notDueYetTitle}
              subtitle={t.dashboard.notDueYetHint}
              count={notDueYet.length}
              countTone="bg-warning text-charcoal"
            >
              {notDueYet.map((person) => (
                <PersonRow
                  key={person.profile_id}
                  person={person}
                  deptName={deptName}
                  unassignedLabel={t.common.unassigned}
                  today={today}
                  canCorrect={canCorrectAttendance}
                  rowTone="bg-warning-soft/60"
                />
              ))}
            </PeopleAccordionItem>
          ) : null}
        </Accordion>
      ) : null}

      {seesFloor ? (
        <Link
          href="/attendance"
          className="-mt-1 inline-flex items-center gap-2 text-sm font-semibold text-muted-foreground transition-colors hover:text-primary"
        >
          {t.dashboard.viewFloorBoard}
          <ArrowRight className="size-4 rtl-flip" />
        </Link>
      ) : null}

      <VizRoot>
        <DailyHours
          data={monthHours}
          title={canSeeEveryone ? t.dashboard.hoursThisMonthAll : t.dashboard.hoursThisMonthMine}
          subtitle={canSeeEveryone ? t.dashboard.hoursChartHintAll : t.dashboard.hoursChartHintMine}
          dutyColor="var(--success)"
        />
      </VizRoot>

      <div className="grid gap-5 xl:grid-cols-3">
        {seesFloor ? (
          <Card className="xl:col-span-2">
            <SectionTitle
              icon={Users}
              title={t.dashboard.byDepartment}
              subtitle={t.dashboard.byDepartmentHint}
              action={
                <Link
                  href="/attendance"
                  className="inline-flex items-center gap-2 rounded-xl bg-secondary px-4 py-2 text-sm font-semibold text-foreground transition-all duration-300 hover:bg-primary-soft hover:text-primary"
                >
                  {t.dashboard.floorBoard}
                  {/* "Onward" is a direction, so the arrow turns round with the page. */}
                  <ArrowRight className="size-4 rtl-flip" />
                </Link>
              }
            ></SectionTitle>

            {byDepartment.size === 0 ? (
              <Empty text={t.dashboard.nobodyTracked} />
            ) : (
              <div className="grid gap-5 sm:grid-cols-2">
                {[...byDepartment.entries()].map(([id, stats]) => (
                  <BarMeter
                    key={id}
                    label={deptName.get(id) ?? t.common.unassigned}
                    value={stats.total > 0 ? (stats.present / stats.total) * 100 : 0}
                    right={<Latin>{`${stats.present}/${stats.total}`}</Latin>}
                  />
                ))}
              </div>
            )}
          </Card>
        ) : null}

        <div className="space-y-5">
          {seesPayroll ? (
            <Card>
              <SectionTitle
                icon={Wallet}
                title={t.dashboard.latestPayRun}
                subtitle={t.dashboard.mostRecentPeriod}
              />
              {period ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-foreground">{period.label}</span>
                    {/*
                     * No `uppercase`: this used to render the raw enum member,
                     * and the transform was what made `review` presentable. The
                     * dictionary already writes it as "In review".
                     */}
                    <span className="rounded-full bg-secondary px-2.5 py-1 text-[10px] font-bold tracking-wide text-muted-foreground">
                      {t.status.payroll[period.status]}
                    </span>
                  </div>
                  {contractFirms.length > 0 ? (
                    <>
                      <Fact
                        label="Total amount"
                        value={
                          <Latin>
                            {formatPKR(Number(period.total_gross) - contractFirmsTotal)}
                          </Latin>
                        }
                      />
                      <Fact
                        label={`+ Contract firm${contractFirms.length === 1 ? "" : "s"}`}
                        value={<Latin>{formatPKR(contractFirmsTotal)}</Latin>}
                      />
                    </>
                  ) : null}
                  <Fact
                    label={contractFirms.length > 0 ? "= Total calculated" : t.dashboard.gross}
                    value={<Latin>{formatPKR(Number(period.total_gross))}</Latin>}
                  />
                  <Fact
                    label="− Deductions"
                    value={
                      <Latin>
                        {formatPKR(Number(period.total_deductions) + Number(period.total_tax))}
                      </Latin>
                    }
                  />
                  <div className="rounded-2xl bg-primary-soft p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                      {t.dashboard.netPayable}
                    </p>
                    <p className="mt-1 text-2xl font-bold tracking-tight text-foreground">
                      <Latin>{formatPKR(Number(period.total_net))}</Latin>
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {/*
                       * Picked on the count rather than suffixed with an "s":
                       * Urdu does not make a plural by adding a letter to the
                       * end of the word.
                       */}
                      <Fill
                        template={
                          period.headcount === 1
                            ? t.dashboard.payRunSummaryOne
                            : t.dashboard.payRunSummary
                        }
                        values={{
                          count: period.headcount,
                          date: formatDate(period.period_end),
                        }}
                      />
                    </p>
                  </div>
                  <Link
                    href="/payroll"
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground shadow-[0_10px_24px_rgb(239_86_25/0.25)] transition-all hover:-translate-y-0.5"
                  >
                    {t.dashboard.openPayroll}
                    <ArrowRight className="size-4 rtl-flip" />
                  </Link>
                </div>
              ) : (
                <Empty text={t.dashboard.noPayPeriod} />
              )}
            </Card>
          ) : null}

          {seesDevices ? (
            <Card>
              <SectionTitle
                icon={Fingerprint}
                title={t.dashboard.terminals}
                subtitle={
                  <Fill
                    template={t.dashboard.terminalsOnline}
                    values={{ online: onlineDevices.length, total: devices.length }}
                  />
                }
              />
              <div className="space-y-2">
                {devices.map((device) => (
                  <Link
                    key={device.id}
                    href={`/devices/${device.id}`}
                    className="flex items-center justify-between gap-3 rounded-2xl bg-secondary px-4 py-3 transition-all hover:bg-primary-soft"
                  >
                    <span className="min-w-0 truncate text-sm font-semibold text-foreground">
                      {device.name}
                    </span>
                    {/* `uppercase` dropped for the same reason as the pay-run badge. */}
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold",
                        device.status === "online"
                          ? "bg-success-soft text-success"
                          : "bg-danger-soft text-danger",
                      )}
                    >
                      {t.status.device[device.status]}
                    </span>
                  </Link>
                ))}
                {devices.length === 0 ? <Empty text={t.dashboard.noTerminals} /> : null}
              </div>
            </Card>
          ) : null}

          {!seesFloor && !seesPayroll && !seesDevices ? (
            <Card>
              <SectionTitle
                icon={BadgeCheck}
                title={t.dashboard.yourRecords}
                subtitle={t.dashboard.everythingAvailable}
              />
              <Link
                href="/me/settings"
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground transition-all hover:-translate-y-0.5"
              >
                {t.dashboard.openMyProfile}
                <ArrowRight className="size-4 rtl-flip" />
              </Link>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function Fact({
  label,
  value,
  tone,
}: {
  label: string;
  value: React.ReactNode;
  tone?: "success" | "warning";
}) {
  return (
    <div className="rounded-2xl bg-secondary px-4 py-3">
      <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p
        className={cn(
          "mt-0.5 truncate text-sm font-bold",
          tone === "success" && "text-success",
          tone === "warning" && "text-warning",
          !tone && "text-foreground",
        )}
      >
        {value}
      </p>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <div className="rounded-2xl bg-secondary p-6 text-center text-sm text-muted-foreground">
      {text}
    </div>
  );
}

/** One of the two dashboard "people worth acting on" sections, collapsed by default. */
function PeopleAccordionItem({
  value,
  icon: Icon,
  title,
  subtitle,
  count,
  countTone,
  children,
}: {
  value: string;
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  subtitle: string;
  count: number;
  countTone: string;
  children: React.ReactNode;
}) {
  return (
    <AccordionItem
      value={value}
      className="overflow-hidden rounded-3xl border border-border bg-card shadow-[0_1px_2px_rgb(0_0_0/0.04),0_8px_24px_rgb(0_0_0/0.05)]"
    >
      <AccordionTrigger className="gap-3 px-4 py-4 hover:no-underline sm:px-6">
        <span className="flex min-w-0 flex-1 items-center gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary-soft text-primary">
            <Icon className="size-5" />
          </span>
          <span className="min-w-0">
            <span className="flex items-center text-lg font-semibold tracking-tight text-foreground">
              {title}
              <span
                className={cn(
                  "ms-2 inline-flex items-center justify-center rounded-full px-2.5 py-0.5 text-xs font-bold",
                  countTone,
                )}
              >
                <Latin>{count}</Latin>
              </span>
            </span>
            <span className="block text-sm font-normal text-muted-foreground">{subtitle}</span>
          </span>
        </span>
      </AccordionTrigger>
      <AccordionContent className="px-4 pb-5 sm:px-6">
        <div className="grid gap-2 sm:grid-cols-2">{children}</div>
      </AccordionContent>
    </AccordionItem>
  );
}

interface LivePerson {
  profile_id: string | null;
  full_name: string | null;
  employee_code: string | null;
  department_id: string | null;
  day_id: string | null;
  work_date: string | null;
  first_in: string | null;
  last_out: string | null;
  day_status: string | null;
}

/** One person, with the mark-present ticket action — shared by both accordion sections. */
function PersonRow({
  person,
  deptName,
  unassignedLabel,
  today,
  canCorrect,
  rowTone,
}: {
  person: LivePerson;
  deptName: Map<string, string>;
  unassignedLabel: string;
  today: string;
  canCorrect: boolean;
  rowTone: string;
}) {
  return (
    <div className={cn("flex items-center gap-3 rounded-2xl p-3", rowTone)}>
      <Avatar name={person.full_name ?? "??"} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-foreground">
          <Latin>{person.full_name}</Latin>
        </p>
        <p className="truncate text-xs text-muted-foreground">
          <Latin>{person.employee_code}</Latin> ·{" "}
          {deptName.get(person.department_id ?? "") ?? unassignedLabel}
        </p>
      </div>
      {canCorrect ? (
        <CorrectDayButton
          day={{
            id: person.day_id,
            profileId: person.profile_id ?? "",
            workDate: person.work_date ?? today,
            firstIn: clockTime(person.first_in),
            lastOut: clockTime(person.last_out),
            status: person.day_status ?? "present",
          }}
        />
      ) : null}
    </div>
  );
}
