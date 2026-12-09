/**
 * Which addresses belong to the Settings control panel.
 *
 * The screens keep the addresses they always had, so nothing that links or
 * revalidates them changed; this is the one list that says they are now parts
 * of one place. The menu highlights Settings on them and the panel's tiles are
 * drawn above them.
 */

const SETTINGS_ROOTS = ["/me/settings", "/devices", "/admin/roles", "/admin/users"] as const;

/** Under /devices, but a screen the floor is watched on rather than a setting. */
const NOT_SETTINGS = ["/devices/live"] as const;

function within(pathname: string, root: string): boolean {
  return pathname === root || pathname.startsWith(`${root}/`);
}

export function isSettingsPath(pathname: string): boolean {
  if (NOT_SETTINGS.some((root) => within(pathname, root))) return false;
  return SETTINGS_ROOTS.some((root) => within(pathname, root));
}

/** Whether a menu entry or a panel tile is the one for this address. */
export function isActivePath(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return within(pathname, href);
}

/**
 * The one menu entry to light up for this address.
 *
 * The longest match wins: /attendance/logs is also under /attendance, and two
 * lit entries say nothing. Settings stands for every screen in its panel.
 */
export function activeMenuHref(pathname: string, hrefs: readonly string[]): string | null {
  if (isSettingsPath(pathname)) return "/me/settings";

  return hrefs
    .filter((href) => isActivePath(pathname, href))
    .reduce<string | null>((best, href) => (best && best.length > href.length ? best : href), null);
}
