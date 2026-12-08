import type { NavIconName } from "@/components/nav-icons";
import { canUseAssistant, isAntrosys, isCLevel } from "@/lib/auth/antrosys";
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
}

export interface NavSection {
  titleKey: NavLabelKey;
  items: readonly NavItem[];
}

/**
 * Only routes that exist are listed. A menu entry pointing at an unbuilt page
 * is worse than a missing one — it reads as a broken system rather than an
 * unfinished one. Entries are added here as each module lands.
 */
const WORK_MODULES: readonly NavItem[] = [
  {
    href: "/",
    labelKey: "dashboard",
    icon: "dashboard",
    requires: [],
    description: "Your day at a glance",
  },
  {
    href: "/assistant",
    labelKey: "ask",
    icon: "assistant",
    // Empty, because permissions cannot express this: the gate is the role.
    // `navigationFor` filters it on canUseAssistant below.
    requires: [],
    description: "Ask a question, by voice or text — Urdu, Roman Urdu or English",
  },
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
    href: "/attendance/depth",
    labelKey: "depthAttendanceLog",
    icon: "depthAttendanceLog",
    requires: ["attendance.view", "attendance.view.all"],
    description: "Every day of every person: in, out, overtime, pay and deductions",
  },
  {
    href: "/calendar",
    labelKey: "workingCalendar",
    icon: "calendar",
    requires: ["calendar.manage", "attendance.view", "attendance.view.all"],
    description: "Which days the factory works, and this Sunday's exception",
  },
  {
    href: "/devices",
    labelKey: "devices",
    icon: "devices",
    requires: ["devices.view", "devices.manage"],
    description: "ZKTeco K50 terminals",
  },
  {
    href: "/devices/live",
    labelKey: "liveFloor",
    icon: "liveFloor",
    requires: ["devices.view", "devices.manage"],
    description: "Check-ins and check-outs as they happen",
  },
  {
    href: "/rates",
    labelKey: "rates",
    icon: "rates",
    requires: ["rates.view", "rates.manage"],
    description: "Overtime, weekend and late-arrival rules",
  },
  {
    href: "/gate",
    labelKey: "gate",
    icon: "gate",
    requires: ["gate.log", "gate.view", "gate.manage"],
    description: "Who and what came through the gate, and when",
  },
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
  {
    href: "/payroll",
    labelKey: "payroll",
    icon: "payroll",
    requires: ["payroll.view", "payroll.run"],
    description: "Pay runs and payslips",
  },
  {
    href: "/salaries",
    labelKey: "salaries",
    icon: "salaries",
    requires: ["payroll.view", "payroll.pay", "payroll.run"],
    description: "Salaries handed over, advances, deductions and loans",
  },
];

/**
 * Antrosys's own. Not the factory's — what the *system* costs to run, which is
 * an Antrosys operating figure and belongs in front of nobody else.
 */
const ANTROSYS_MODULES: readonly NavItem[] = [
  {
    href: "/admin/claude-spend",
    labelKey: "claudeSpend",
    icon: "claudeSpend",
    // Empty, because permissions cannot express this: the CEO holds every one
    // of them. `navigationFor` filters this list on the role instead.
    requires: [],
    description: "What the assistant costs, in rupees",
  },
];

/** Governance — the Admin/CEO control surface. */
const GOVERNANCE_MODULES: readonly NavItem[] = [
  {
    href: "/admin/users",
    labelKey: "users",
    icon: "users",
    requires: ["people.manage"],
    description: "Add users and grant individual access",
  },
  {
    href: "/admin/roles",
    labelKey: "roles",
    icon: "roles",
    requires: ["access.manage"],
    description: "Create roles and choose what each can do",
  },
  {
    href: "/canteen/settings",
    labelKey: "canteenSettings",
    icon: "canteenSettings",
    requires: ["canteen.manage"],
    description: "Serving times, and which terminals scan for meals",
  },
];

/**
 * Self-service. Everyone gets these regardless of role — the CEO still has
 * their own payslip to read.
 */
const SELF_MODULES: readonly NavItem[] = [
  { href: "/me/settings", labelKey: "settings", icon: "settings", requires: [] },
];

function visible(items: readonly NavItem[], session: Session | null): NavItem[] {
  return items.filter(
    (item) => item.requires.length === 0 || item.requires.some((p) => session?.permissions.has(p)),
  );
}

/** The menu for this user, with empty sections dropped. */
export function navigationFor(session: Session | null): NavSection[] {
  const sections: NavSection[] = [
    {
      titleKey: "workspace",
      items: visible(WORK_MODULES, session).filter(
        // Ask is role-gated, not permission-gated — every question costs money
        // against a monthly ceiling. See lib/auth/antrosys.ts.
        (item) => item.href !== "/assistant" || canUseAssistant(session),
      ),
    },
    {
      titleKey: "administration",
      items: [
        ...visible(GOVERNANCE_MODULES, session),
        // C-Level sees what the assistant costs against its monthly limit —
        // not Antrosys's account statement or its rate settings.
        ...(isCLevel(session) && !isAntrosys(session) ? ANTROSYS_MODULES : []),
      ],
    },
    // Filtered on the role, not on a permission — see ANTROSYS_MODULES.
    { titleKey: "antrosys", items: isAntrosys(session) ? [...ANTROSYS_MODULES] : [] },
    { titleKey: "myRecords", items: visible(SELF_MODULES, session) },
  ];

  return sections.filter((section) => section.items.length > 0);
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
  return "/me/settings";
}
