/**
 * Whether the desktop sidebar is folded down to its icons.
 *
 * A cookie rather than local storage, for the same reason as the theme: the
 * server reads it and the page arrives at the right width, instead of painting
 * a wide sidebar and then snapping it shut.
 */

export const SIDEBAR_COOKIE = "radoflow-sidebar";
const SIDEBAR_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** Open unless this device has deliberately closed it. */
export function isSidebarCollapsed(value: unknown): boolean {
  return value === "collapsed";
}

export function rememberSidebar(collapsed: boolean): void {
  if (typeof document === "undefined") return;
  const value = collapsed ? "collapsed" : "open";
  document.cookie = `${SIDEBAR_COOKIE}=${value}; path=/; max-age=${SIDEBAR_COOKIE_MAX_AGE}; samesite=lax`;
}
