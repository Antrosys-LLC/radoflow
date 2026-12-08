import Link from "next/link";
import { CreditCard, Fingerprint, KeyRound, ScanFace } from "lucide-react";

import { AntrosysRibbon, showsAntrosysRibbon } from "@/components/antrosys-ribbon";
import { AssistantWidget } from "@/components/assistant/assistant-widget";
import { Fill } from "@/components/fill";
import { LanguageSwitch } from "@/components/language-switch";
import { Latin } from "@/components/latin";
import { ClockAndDate } from "@/components/clock-and-date";
import { ProfileMenu } from "@/components/profile-menu";
import { AppSidebar, MobileNav } from "@/components/sidebar-nav";
import { ThemeSwitch } from "@/components/theme-switch";
import { canUseAssistant } from "@/lib/auth/antrosys";
import { dictionaryFor } from "@/lib/i18n";
import { navigationFor } from "@/lib/navigation";
import type { Session } from "@/lib/auth/session";
import type { ThemeChoice } from "@/lib/theme";
import { cn } from "@/lib/utils";

/**
 * The signed-in application frame.
 *
 * A server component: the menu is built from the session's permissions before
 * anything reaches the browser, so a role never receives markup for modules it
 * cannot open.
 */
export function AppShell({
  session,
  theme,
  sidebarCollapsed,
  pendingApprovals,
  children,
}: {
  session: Session;
  /** The stored theme choice, so the switch opens on the right option. */
  theme: ThemeChoice;
  /** Whether this device left the desktop sidebar folded to icons. */
  sidebarCollapsed: boolean;
  /** Requests waiting on this person, for the badge on the menu entry. */
  pendingApprovals: number;
  children: React.ReactNode;
}) {
  const t = dictionaryFor(session.profile.language);
  const sections = navigationFor(session);
  const showRibbon = showsAntrosysRibbon(session);
  // Same gate as the /assistant page and the API route, so the button is
  // never rendered for somebody whose question would be refused anyway.
  const showAssistant = canUseAssistant(session);

  return (
    /*
     * Two measurements the whole frame hangs off: the height of the top bar,
     * and of the Antrosys strip where it is pinned (desktop only). The sidebar,
     * the page's bottom padding and any bar a page pins to the bottom read
     * them, so nothing ends up underneath either.
     */
    <div
      className={cn(
        "min-h-screen bg-background [--header-h:4rem] [--ribbon-h:0px]",
        showRibbon && "lg:[--ribbon-h:1.75rem]",
      )}
    >
      <header className="sticky top-0 z-30 flex h-(--header-h) items-center border-b border-border bg-card px-3 lg:px-4">
        <div className="flex w-full min-w-0 items-center gap-2 sm:gap-3">
          {/* The mark and the name link home; the vendor's name links to the
              vendor. Nested anchors are invalid, so the two are siblings
              rather than one wrapping the other. */}
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <Link href="/" aria-label="Rado Dyeing &amp; Textile" className="shrink-0">
              {/* No plate behind it: the mark carries its own transparency,
                  and a white tile on a cream header reads as a sticker. */}
              <span className="flex size-9 items-center justify-center sm:size-10">
                {/* A plain img: a fixed 9 KB mark with a declared box, so there
                    is no layout shift for next/image to prevent. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/rado-logo.png"
                  alt=""
                  aria-hidden
                  width={40}
                  height={40}
                  className="size-full object-contain"
                />
              </span>
            </Link>
            <div className="min-w-0 leading-tight">
              <Link
                href="/"
                className="block truncate text-sm font-bold tracking-tight text-foreground"
              >
                <Latin>Rado Dyeing &amp; Textile</Latin>
              </Link>
              <p className="truncate text-[11px] text-muted-foreground">
                <Fill
                  template={t.common.engineeredBy}
                  values={{
                    company: (
                      <a
                        href="https://www.antrosys.com"
                        target="_blank"
                        rel="noreferrer noopener"
                        className="underline-offset-2 hover:underline"
                      >
                        Antrosys
                      </a>
                    ),
                  }}
                />
              </p>
            </div>
          </div>

          <div className="ms-auto flex shrink-0 items-center gap-2 sm:gap-3">
            {/* How staff can identify themselves at a terminal. The model name
                meant nothing to anyone on the floor; the four methods do. */}
            <span
              className="hidden items-center gap-2 rounded-2xl bg-success-soft px-3 py-2 text-success lg:inline-flex"
              title={t.common.identifyMethods}
            >
              <Fingerprint className="size-4" aria-hidden />
              <CreditCard className="size-4" aria-hidden />
              <ScanFace className="size-4" aria-hidden />
              <KeyRound className="size-4" aria-hidden />
              <span className="sr-only">{t.common.identifyMethodsHint}</span>
            </span>
            <ClockAndDate />
            <ThemeSwitch initial={theme} />
            <LanguageSwitch />
            <ProfileMenu session={session} />
          </div>
        </div>
      </header>

      <div className="flex">
        <AppSidebar
          sections={sections}
          pendingApprovals={pendingApprovals}
          initialCollapsed={sidebarCollapsed}
        />

        {/* On a phone the strip is in the flow and carries its own clearance
            above the bottom bar; without it the page has to clear that bar. On
            a laptop the page clears the pinned strip and the Ask button. */}
        <main
          className={cn(
            "min-w-0 flex-1 px-3 pt-4 sm:px-5 lg:px-6 lg:pt-6",
            showRibbon ? "pb-5" : "pb-24",
            showAssistant
              ? "lg:pb-[calc(var(--ribbon-h)+5rem)]"
              : "lg:pb-[calc(var(--ribbon-h)+1.5rem)]",
          )}
        >
          {children}
        </main>
      </div>

      {showRibbon ? <AntrosysRibbon /> : null}
      <MobileNav sections={sections} pendingApprovals={pendingApprovals} />

      {showAssistant ? (
        <AssistantWidget
          firstName={session.profile.fullName.split(" ")[0] ?? t.common.nameFallback}
          hasRibbon={showRibbon}
        />
      ) : null}
    </div>
  );
}
