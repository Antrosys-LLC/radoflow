import { describe, expect, it } from "vitest";

import { activeMenuHref, isSettingsPath } from "./settings-path";

describe("the Settings control panel", () => {
  it.each(["/me/settings", "/devices", "/devices/abc", "/admin/roles", "/admin/users"])(
    "holds %s",
    (pathname) => {
      expect(isSettingsPath(pathname)).toBe(true);
      expect(activeMenuHref(pathname, ["/", "/me/settings"])).toBe("/me/settings");
    },
  );

  it.each(["/", "/devices/live", "/canteen", "/canteen/history", "/canteen/settings", "/payroll"])(
    "does not hold %s",
    (pathname) => {
      expect(isSettingsPath(pathname)).toBe(false);
    },
  );

  const menu = [
    "/",
    "/attendance",
    "/attendance/logs",
    "/canteen",
    "/canteen/settings",
    "/devices/live",
    "/me/settings",
  ];

  it.each([
    ["/", "/"],
    ["/attendance", "/attendance"],
    ["/attendance/logs", "/attendance/logs"],
    ["/canteen/settings", "/canteen/settings"],
    ["/devices/live", "/devices/live"],
    ["/devices", "/me/settings"],
    ["/nowhere", null],
  ])("lights one menu entry on %s", (pathname, href) => {
    expect(activeMenuHref(pathname, menu)).toBe(href);
  });
});
