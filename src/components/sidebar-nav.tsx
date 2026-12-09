"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ChevronDown, Menu, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";

import { useDictionary, useLanguage } from "@/components/language-provider";
import { Latin } from "@/components/latin";
import { NavIcon } from "@/components/nav-icons";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { directionFor } from "@/lib/i18n";
import { activeMenuHref } from "@/lib/settings-path";
import { rememberSidebar } from "@/lib/sidebar";
import { cn } from "@/lib/utils";
import type { NavEntry, NavGroup, NavItem, NavSection } from "@/lib/navigation";

/**
 * How many requests are waiting on this person, as a badge.
 *
 * Only ever on Approvals, and only when there is something there: a zero on a
 * menu entry is a number to read and dismiss every time the page loads, which
 * is worse than no number at all.
 */
function PendingBadge({ count }: { count: number }) {
  if (count <= 0) return null;

  return (
    <span className="ms-auto inline-flex min-w-5 items-center justify-center rounded-full bg-danger px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-white">
      <Latin>{count}</Latin>
    </span>
  );
}

/**
 * The label of an icon-only control, on hover or keyboard focus.
 *
 * Drawn through a portal: the list scrolls, which would clip anything
 * positioned inside it, and a native `title` takes a second to appear. It
 * opens towards the page, which in Urdu is the left.
 */
function SideHint({ label, children }: { label: string; children: React.ReactElement }) {
  const side = directionFor(useLanguage()) === "rtl" ? "left" : "right";

  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side={side} sideOffset={10} className="font-semibold">
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

/** Every page in the menu, parents opened out, in menu order. */
function pagesOf(sections: NavSection[]): NavItem[] {
  return sections.flatMap((section) =>
    section.items.flatMap((entry: NavEntry) => ("items" in entry ? entry.items : [entry])),
  );
}

/** The one page in the menu that stands for where we are. */
function useActiveHref(sections: NavSection[]): string | null {
  const pathname = usePathname();
  return activeMenuHref(
    pathname,
    pagesOf(sections).map((item) => item.href),
  );
}

const ROW = "relative flex items-center gap-3 rounded-xl text-sm font-semibold transition-colors";
const LIT = "bg-primary text-primary-foreground";
const DIM = "text-muted-foreground hover:bg-secondary hover:text-foreground";

function PageLink({
  item,
  active,
  pending = 0,
  collapsed = false,
  nested = false,
}: {
  item: NavItem;
  active: boolean;
  pending?: number;
  collapsed?: boolean;
  /** Under a parent: indented, and a size down. */
  nested?: boolean;
}) {
  const t = useDictionary();
  const label = t.nav[item.labelKey];
  const link = (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        ROW,
        nested ? "py-2" : "py-2.5",
        collapsed ? "justify-center" : "px-3",
        active ? LIT : DIM,
      )}
    >
      <NavIcon name={item.icon} className={cn("shrink-0", nested ? "size-4" : "size-5")} />
      {/* Hidden from the eye when collapsed, still the link's name. */}
      <span className={collapsed ? "sr-only" : "min-w-0"}>{label}</span>
      {collapsed && pending > 0 ? (
        <span className="absolute end-0.5 top-0.5 inline-flex min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[9px] font-bold tabular-nums text-white">
          <Latin>{pending}</Latin>
        </span>
      ) : (
        <PendingBadge count={pending} />
      )}
    </Link>
  );

  return collapsed ? <SideHint label={label}>{link}</SideHint> : link;
}

/**
 * A parent and the pages under it.
 *
 * Open when it holds the page being looked at, until the person says
 * otherwise. With the sidebar folded there is no room underneath, so the pages
 * open in a menu beside the icon instead.
 */
function Group({
  group,
  activeHref,
  collapsed,
}: {
  group: NavGroup;
  activeHref: string | null;
  collapsed: boolean;
}) {
  const t = useDictionary();
  const direction = directionFor(useLanguage());
  const [chosen, setChosen] = useState<boolean | null>(null);
  const holdsActive = group.items.some((item) => item.href === activeHref);
  const open = chosen ?? holdsActive;
  const label = t.nav[group.labelKey];

  if (collapsed) {
    return (
      <DropdownMenu dir={direction}>
        <SideHint label={label}>
          <DropdownMenuTrigger
            aria-label={label}
            className={cn(ROW, "w-full justify-center py-2.5", holdsActive ? LIT : DIM)}
          >
            <NavIcon name={group.icon} className="size-5 shrink-0" />
          </DropdownMenuTrigger>
        </SideHint>
        <DropdownMenuContent
          side={direction === "rtl" ? "left" : "right"}
          align="start"
          sideOffset={10}
          className="min-w-52 rounded-xl"
        >
          <DropdownMenuLabel>{label}</DropdownMenuLabel>
          {group.items.map((item) => (
            <DropdownMenuItem key={item.href} asChild>
              <Link
                href={item.href}
                aria-current={item.href === activeHref ? "page" : undefined}
                className={cn(
                  "cursor-pointer gap-3 py-2 font-semibold",
                  item.href === activeHref && "bg-primary-soft text-primary",
                )}
              >
                <NavIcon name={item.icon} className="size-4 shrink-0" />
                {t.nav[item.labelKey]}
              </Link>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => setChosen(!open)}
        aria-expanded={open}
        className={cn(
          ROW,
          "w-full gap-2.5 px-3 py-2.5 text-start",
          // Closed over the current page, the parent says where you are.
          holdsActive && !open ? "bg-primary-soft text-primary" : DIM,
          holdsActive && open && "text-foreground",
        )}
      >
        <NavIcon name={group.icon} className="size-5 shrink-0" />
        <span className="min-w-0 flex-1">{label}</span>
        <ChevronDown
          className={cn("size-4 shrink-0 transition-transform", open && "rotate-180")}
          aria-hidden
        />
      </button>
      {open ? (
        <div className="ms-5 mt-1 flex flex-col gap-0.5 border-s border-border ps-2">
          {group.items.map((item) => (
            <PageLink key={item.href} item={item} active={item.href === activeHref} nested />
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function SidebarNav({
  sections,
  pendingApprovals = 0,
  collapsed = false,
}: {
  sections: NavSection[];
  pendingApprovals?: number;
  /** Icons only, with each label as a hint. */
  collapsed?: boolean;
}) {
  const activeHref = useActiveHref(sections);
  const t = useDictionary();

  return (
    <nav className={cn("flex flex-col", collapsed ? "gap-2" : "gap-5")}>
      {sections.map((section, index) => (
        <div key={section.titleKey}>
          {collapsed ? (
            // A rule stands in for the heading there is no room to read.
            index > 0 ? (
              <div className="mx-2 mb-2 border-t border-border" />
            ) : null
          ) : (
            <p className="px-3 pb-2 text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
              {t.nav[section.titleKey]}
            </p>
          )}
          <div className="flex flex-col gap-1">
            {section.items.map((entry) =>
              "items" in entry ? (
                <Group
                  key={entry.labelKey}
                  group={entry}
                  activeHref={activeHref}
                  collapsed={collapsed}
                />
              ) : (
                <PageLink
                  key={entry.href}
                  item={entry}
                  active={entry.href === activeHref}
                  pending={entry.href === "/approvals" ? pendingApprovals : 0}
                  collapsed={collapsed}
                />
              ),
            )}
          </div>
        </div>
      ))}
    </nav>
  );
}

/**
 * The desktop sidebar: against the edge of the screen, from the top bar down,
 * and folded to icons when the person wants the width for a table.
 *
 * It lives in the layout, so the choice holds across pages by itself; the
 * cookie is for the next full load.
 */
export function AppSidebar({
  sections,
  pendingApprovals = 0,
  initialCollapsed,
}: {
  sections: NavSection[];
  pendingApprovals?: number;
  initialCollapsed: boolean;
}) {
  const t = useDictionary();
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const toggleLabel = collapsed ? t.common.openMenu : t.common.closeMenu;
  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose;

  function toggle() {
    setCollapsed(!collapsed);
    rememberSidebar(!collapsed);
  }

  const button = (
    <button
      type="button"
      onClick={toggle}
      aria-expanded={!collapsed}
      aria-label={toggleLabel}
      className={cn(
        "flex w-full items-center gap-3 rounded-xl py-2.5 text-sm font-semibold text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground",
        collapsed ? "justify-center" : "px-3",
      )}
    >
      <ToggleIcon className="rtl-flip size-5 shrink-0" aria-hidden />
      {collapsed ? null : <span>{toggleLabel}</span>}
    </button>
  );

  return (
    <TooltipProvider delayDuration={100}>
      <aside
        className={cn(
          "sticky top-(--header-h) z-20 hidden h-[calc(100dvh-var(--header-h)-var(--ribbon-h))] shrink-0 flex-col self-start border-e border-border bg-card transition-[width] duration-200 lg:flex",
          collapsed ? "w-[4.5rem]" : "w-72",
        )}
      >
        {/* Above the list rather than under it, so it never scrolls away. */}
        <div className="border-b border-border p-2">
          {collapsed ? <SideHint label={toggleLabel}>{button}</SideHint> : button}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain p-2 pt-3 [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin]">
          <SidebarNav
            sections={sections}
            pendingApprovals={pendingApprovals}
            collapsed={collapsed}
          />
        </div>
      </aside>
    </TooltipProvider>
  );
}

/**
 * Bottom bar for the factory floor.
 *
 * Four destinations stay one tap away, one-handed on a phone; a fifth button,
 * More, opens a sheet with every page the person can open, grouped as in the
 * sidebar. Before it, everything past the fifth entry (the canteen among them)
 * could not be reached from a phone at all.
 */
export function MobileNav({
  sections,
  pendingApprovals = 0,
}: {
  sections: NavSection[];
  pendingApprovals?: number;
}) {
  const pathname = usePathname();
  const t = useDictionary();
  const [open, setOpen] = useState(false);
  const activeHref = useActiveHref(sections);
  const all = pagesOf(sections);
  const primary = all.length > 5 ? all.slice(0, 4) : all;
  const hasMore = all.length > 5;
  const moreActive =
    hasMore && !primary.some((item) => item.href === activeHref) && pathname !== "/";

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  const badge = (count: number) =>
    count > 0 ? (
      <span className="absolute -end-2 -top-1 inline-flex min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[9px] font-bold tabular-nums text-white">
        <Latin>{count}</Latin>
      </span>
    ) : null;

  return (
    <>
      {open ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label={t.common.close}
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-black/40"
          />
          <div className="absolute inset-x-0 bottom-0 flex max-h-[85vh] flex-col rounded-t-3xl border-t border-border bg-card shadow-2xl">
            <div className="flex items-center justify-between px-5 pb-2 pt-4">
              <p className="text-sm font-bold text-foreground">{t.common.more}</p>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-xl p-2 text-muted-foreground hover:bg-secondary"
                aria-label={t.common.close}
              >
                <X className="size-5" />
              </button>
            </div>
            {/* Choosing a page closes the sheet; left open it would cover the page. */}
            <div
              className="overflow-y-auto overscroll-contain px-3 pb-24"
              onClick={(event) => {
                if ((event.target as HTMLElement).closest("a")) setOpen(false);
              }}
            >
              <SidebarNav sections={sections} pendingApprovals={pendingApprovals} />
            </div>
          </div>
        </div>
      ) : null}

      <nav className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-card/95 px-2 py-2 lg:hidden">
        <div className="flex items-stretch justify-around gap-1">
          {primary.map((item) => {
            const active = item.href === activeHref;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-w-0 flex-1 flex-col items-center gap-1 rounded-2xl px-1 py-2 text-[10px] font-semibold transition-all duration-300 ease-in-out",
                  active ? "bg-primary-soft text-primary" : "text-muted-foreground",
                )}
              >
                <span className="relative">
                  <NavIcon name={item.icon} className="size-6 shrink-0" />
                  {item.href === "/approvals" ? badge(pendingApprovals) : null}
                </span>
                <span className="w-full truncate text-center">{t.nav[item.labelKey]}</span>
              </Link>
            );
          })}
          {hasMore ? (
            <button
              type="button"
              onClick={() => setOpen((now) => !now)}
              aria-expanded={open}
              className={cn(
                "flex min-w-0 flex-1 flex-col items-center gap-1 rounded-2xl px-1 py-2 text-[10px] font-semibold transition-all duration-300 ease-in-out",
                open || moreActive ? "bg-primary-soft text-primary" : "text-muted-foreground",
              )}
            >
              <span className="relative">
                <Menu className="size-6 shrink-0" />
                {pendingApprovals > 0 && !primary.some((i) => i.href === "/approvals")
                  ? badge(pendingApprovals)
                  : null}
              </span>
              <span className="w-full truncate text-center">{t.common.more}</span>
            </button>
          ) : null}
        </div>
      </nav>
    </>
  );
}
