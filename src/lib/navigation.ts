import type { NavIconName } from "@/components/nav-icons";
import { isCLevel, isLeadership } from "@/lib/auth/antrosys";
import type { Session } from "@/lib/auth/session";
import type { Dictionary } from "@/lib/i18n";

/**
 * The menu is derived from permissions, not from a role name.
 *
 * That is what makes the Admin's "add a role" feature real: a new role picks up
 * whatever modules its granted permissions unlock, with no code change here.
 * Each entry declares what it needs; the shell shows what the user holds.
 *
 * `icon` is a string key rather than a component because this list is built on
 * the server and handed to a client component — functions cannot cross that
 * boundary. See components/nav-icons.tsx.
 *
 * `labelKey` and `titleKey` are string keys for the same reason: the menu is
 * resolved against the dictionary where it renders, so this stays a plain data
 * structure that survives the crossing.
 */

/**
 * A key into the dictionary's `nav` group.
 *
 * The *type* is imported; the dictionary itself is not. `import type` is erased
 * before this module runs, so nothing here becomes a value that has to cross
 * the server/client boundary — while a misspelled key is still a build error
 * rather than a blank menu entry somebody finds on the floor.
 */
export type NavLabelKey = keyof Dictionary["nav"];

export interface NavItem {
  href: string;
  labelKey: NavLabelKey;
  icon: NavIconName;
  /** Shown when the user holds ANY of these. Empty means always visible. */
  requires: readonly string[];
  /**
   * Never rendered — neither `SidebarNav` nor `MobileNav` reads it — so it is
   * left untranslated English. Key it when something puts it on a screen.
   */
  description?: string;
  /**
   * Hidden from leadership (owner, C-Level, Antrosys), who already see the
   * whole factory: My Record is for everybody whose view is their own.
   */
  staffOnly?: boolean;
}

/** A parent in the menu that opens onto its pages. It has no page of its own. */
export interface NavGroup {
  labelKey: NavLabelKey;
  icon: NavIconName;
  items: readonly NavItem[];
}

export type NavEntry = NavItem | NavGroup;

export interface NavSection {
  titleKey: NavLabelKey;
  items: readonly NavEntry[];
}

/**
 * Only routes that exist are listed. A menu entry pointing at an unbuilt page
 * is worse than a missing one — it reads as a broken system rather than an
 * unfinished one. Entries are added here as each module lands.
 */
const WORK_MENU: readonly NavEntry[] = [
  {
    href: "/",
    labelKey: "dashboard",
    icon: "dashboard",
    requires: [],
    description: "Your day at a glance",
  },
  {
    href: "/me",
    labelKey: "myRecord",
    icon: "profile",
    requires: [],
    staffOnly: true,
    description: "Your own attendance, pay, canteen meals and access, from day one",
  },
  {
    labelKey: "attendanceManagement",
    icon: "attendanceManagement",
    items: [
      {
        href: "/attendance",
        labelKey: "attendance",
        icon: "attendance",
        requires: ["attendance.view", "attendance.view.all"],
        description: "Daily attendance and corrections",
      },
      {
        href: "/attendance/register",
        labelKey: "checkInOut",
        icon: "checkInOut",
        requires: ["attendance.view", "attendance.view.all"],
        description: "Who came in today, and when",
      },
      {
        href: "/attendance/logs",
        labelKey: "attendanceLog",
        icon: "attendanceLog",
        requires: ["attendance.view", "attendance.view.all"],
        description: "Punches, hours and what they pay",
      },
      {
        href: "/devices/live",
        labelKey: "liveFloor",
        icon: "liveFloor",
        requires: ["devices.view", "devices.manage"],
        description: "Check-ins and check-outs as they happen",
      },
      {
        href: "/calendar",
        labelKey: "workingCalendar",
        icon: "calendar",
        requires: ["calendar.manage", "attendance.view", "attendance.view.all"],
        description: "Which days the factory works, and this Sunday's exception",
      },
    ],
  },
  {
    labelKey: "gateManagement",
    icon: "gateManagement",
    items: [
      {
        href: "/gate",
        labelKey: "gate",
        icon: "gate",
        requires: ["gate.log", "gate.view", "gate.manage"],
        description: "Who and what came through the gate, and when",
      },
    ],
  },
  {
    labelKey: "canteenManagement",
    icon: "canteenManagement",
    items: [
      {
        href: "/canteen",
        labelKey: "canteen",
        icon: "canteen",
        requires: ["canteen.serve", "canteen.view"],
        description: "The serving counter, and who has eaten",
      },
      {
        href: "/canteen/history",
        labelKey: "canteenHistory",
        icon: "canteenHistory",
        requires: ["canteen.view"],
        description: "Every meal served, and what it came to",
      },
      {
        href: "/canteen/settings",
        labelKey: "canteenSettings",
        icon: "canteenSettings",
        requires: ["canteen.manage"],
        description: "Serving times, and which terminals scan for meals",
      },
    ],
  },
  {
    labelKey: "finances",
    icon: "finances",
    items: [
      {
        href: "/payroll",
        labelKey: "payroll",
        icon: "payroll",
        requires: ["payroll.view", "payroll.run"],
        description: "Pay runs and payslips",
      },
      {
        href: "/rates",
        labelKey: "rates",
        icon: "rates",
        requires: ["rates.view", "rates.manage"],
        description: "Overtime, weekend and late-arrival rules",
      },
      {
        href: "/salaries",
        labelKey: "salaries",
        icon: "salaries",
        requires: ["payroll.view", "payroll.pay", "payroll.run"],
        description: "Salaries handed over, advances, deductions and loans",
      },
      {
        href: "/attendance/depth",
        labelKey: "depthAttendanceLog",
        icon: "depthAttendanceLog",
        requires: ["attendance.view", "attendance.view.all"],
        description: "Every day of every person: in, out, overtime, pay and deductions",
      },
    ],
  },
  {
    href: "/approvals",
    labelKey: "approvals",
    icon: "leave",
    // Everyone: a manager opens it to watch what they asked for, a director to
    // decide. The row policy is what limits each of them to their own.
    requires: [],
    description: "Changes waiting for a decision, and the ones you asked for",
  },
  {
    href: "/reports",
    labelKey: "reports",
    icon: "reports",
    requires: ["reports.view"],
    description: "Attendance and pay across the factory",
  },
];

/**
 * The Settings control panel, in the order the office asked for. Profile is
 * everybody's; the rest appear for whoever holds the permission.
 */
const SETTINGS_MODULES: readonly NavItem[] = [
  { href: "/me/settings", labelKey: "profile", icon: "profile", requires: [] },
  {
    href: "/devices",
    labelKey: "devices",
    icon: "devices",
    requires: ["devices.view", "devices.manage"],
    description: "ZKTeco K50 terminals",
  },
  {
    href: "/admin/roles",
    labelKey: "roles",
    icon: "roles",
    requires: ["access.manage"],
    description: "Create roles and choose what each can do",
  },
  {
    href: "/admin/users",
    labelKey: "users",
    icon: "users",
    requires: ["people.manage"],
    description: "Add users and grant individual access",
  },
];

/** The one sidebar entry that opens the panel. Everyone has it. */
const SETTINGS_ENTRY: NavItem = {
  href: "/me/settings",
  labelKey: "settings",
  icon: "settings",
  requires: [],
};

/** The panel's tiles for this user. */
export function settingsFor(session: Session | null): NavItem[] {
  return visible(SETTINGS_MODULES, session);
}

function visible(items: readonly NavItem[], session: Session | null): NavItem[] {
  return items.filter(
    (item) =>
      !(item.staffOnly && isLeadership(session)) &&
      (item.requires.length === 0 || item.requires.some((p) => session?.permissions.has(p))),
  );
}

/** The menu for this user. A parent with nothing under it is dropped. */
export function navigationFor(session: Session | null): NavSection[] {
  const entries = WORK_MENU.flatMap((entry): NavEntry[] => {
    if (!("items" in entry)) return visible([entry], session);
    const items = visible(entry.items, session);
    return items.length > 0 ? [{ ...entry, items }] : [];
  });

  return [{ titleKey: "workspace", items: [...entries, SETTINGS_ENTRY] }];
}

/**
 * Where a role lands after signing in.
 *
 * Ordered by how much of the business the permission implies, so Operations
 * opens on attendance rather than a payroll page it cannot read.
 */
export function landingPathFor(session: Session | null): string {
  if (!session) return "/login";
  if (session.isSuperuser || isCLevel(session)) return "/";
  if (session.permissions.has("attendance.view.all")) return "/attendance";
  if (session.permissions.has("attendance.view")) return "/attendance";
  if (session.permissions.has("payroll.view")) return "/payroll";
  /*
   * A gate supervisor holds one screen. Landing them on their settings — the
   * fallback below — would mean signing in and then going looking for the only
   * thing they came to do.
   */
  if (session.permissions.has("gate.log")) return "/gate";
  // Somebody who can see only themselves lands on their own record.
  return "/me";
}
