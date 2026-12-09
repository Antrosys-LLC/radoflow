"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { useDictionary } from "@/components/language-provider";
import { NavIcon } from "@/components/nav-icons";
import { isActivePath, isSettingsPath } from "@/lib/settings-path";
import { cn } from "@/lib/utils";
import type { NavItem } from "@/lib/navigation";

/**
 * The control panel above every settings screen.
 *
 * Wraps the page rather than living in a nested layout, so the five screens
 * stay where they are on disk and in the address bar. `items` has already been
 * filtered by permission on the server.
 */
export function SettingsPanel({
  items,
  children,
}: {
  items: readonly NavItem[];
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const t = useDictionary();

  // Somebody with only their profile has nothing to switch between.
  if (!isSettingsPath(pathname) || items.length < 2) return children;

  return (
    <div className="space-y-5">
      <section className="card-soft p-3 sm:p-4">
        <p className="px-1 pb-3 text-lg font-bold tracking-tight text-foreground">
          {t.nav.settings}
        </p>
        <nav className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
          {items.map((item) => {
            const active = isActivePath(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-2xl px-3 py-3 text-sm font-semibold transition-colors",
                  active
                    ? "bg-primary text-primary-foreground"
                    : "bg-secondary text-foreground hover:bg-primary-soft hover:text-primary",
                )}
              >
                <NavIcon name={item.icon} className="size-5 shrink-0" />
                <span className="min-w-0">{t.nav[item.labelKey]}</span>
              </Link>
            );
          })}
        </nav>
      </section>

      {children}
    </div>
  );
}
