"use client";

/**
 * Customer app frame.
 *
 * Phones / tablets (< lg, < 1024px): centered mobile container (max-w-md) on a
 * soft brand backdrop, content, a slot above the tab bar for
 * <FloatingCartBar />, and the bottom tab bar (Beranda · Peta · Pesanan ·
 * Dampak · Akun). The tab bar shows on the five tab roots only; deeper screens
 * (warung, checkout, order detail) get the full height. The cart bar shows
 * where shopping happens (discover, map, warung).
 *
 * Laptops / desktops (lg+, ≥ 1024px): <DesktopTopNav /> (sticky, full viewport
 * width: logo, tabs, location, cart, theme, login) on every customer page; the bottom
 * tab bar and FloatingCartBar are display:none. The phone column becomes a
 * full-width page on the brand backdrop and <main> is a centred container:
 *
 *   max-w-[1280px], mx-auto, lg:px-4  (pages keep their own px-4 → 32px gutter,
 *   aligned with the logo in the top nav)
 *
 * ── Width contract for page agents ────────────────────────────────────────
 * Children decide. Put `data-shell-width` on ANY element the page renders
 * (usually the page root) and <main> adapts on lg+ (CSS :has, no JS):
 *   (none)                     → default 1280px container
 *   data-shell-width="narrow"  → 896px (max-w-4xl): checkout, order detail,
 *                                 forms; content is centred
 *   data-shell-width="full"    → no max width and no padding (edge-to-edge,
 *                                 e.g. /map). The page owns its gutters.
 * On phones the attribute does nothing.
 *
 * Other lg+ notes for pages:
 *  - The desktop nav is 4rem tall (`top-16` for sticky in-page elements;
 *    `lg:h-[calc(100dvh-4rem)]` for full-height pages like /map).
 *  - The desktop nav already shows <LocationPill />; hide the page's own copy
 *    with `lg:hidden` (display:none, so no duplicate for screen readers).
 *  - ShellHeader / PageHeader render as an in-page title row on lg+.
 *  - The FloatingCartBar is hidden on lg+; the cart lives in the top nav. A
 *    page may render its own desktop cart panel (wrap it in `hidden lg:block`).
 *  - Bottom sheets: use <ResponsiveSheet> (src/components/common/responsive-sheet.tsx).
 */
import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { HomeIcon, LeafIcon, MapIcon, MessagesSquareIcon, ReceiptTextIcon, UserRoundIcon, type LucideIcon } from "lucide-react";
import { AssistantFloatingButton } from "@/components/common/assistant-widget";
import { FloatingCartBar } from "@/components/common/floating-cart-bar";
import { ActiveOrderBar, useActiveOrder } from "./active-order-bar";
import { DesktopTopNav } from "./desktop-top-nav";
import { cn } from "@/lib/utils";
import { selectCartCount, useCartStore } from "@/stores/cart";
import { useStoresHydrated } from "@/stores/hydration";
import { useTicketsStore } from "@/stores/tickets";
import { isCustomerTabRoot, showsCartBar } from "./nav-logic";

export type ShellTab = { href: string; label: string; icon: LucideIcon };

export const CUSTOMER_TABS: readonly ShellTab[] = [
  { href: "/discover", label: "Beranda", icon: HomeIcon },
  { href: "/forum", label: "Forum", icon: MessagesSquareIcon },
  { href: "/map", label: "Peta", icon: MapIcon },
  { href: "/orders", label: "Pesanan", icon: ReceiptTextIcon },
  { href: "/impact", label: "Dampak", icon: LeafIcon },
  { href: "/profile", label: "Akun", icon: UserRoundIcon },
];

export { isCustomerTabRoot } from "./nav-logic";

function isActiveTab(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function CustomerShell({
  children,
  previewPathname,
}: {
  children: ReactNode;
  /** Dev gallery only: render as if at this path. */
  previewPathname?: string;
}) {
  return (
    <div className="app-backdrop min-h-dvh">
      <div className="relative mx-auto flex min-h-dvh w-full max-w-md flex-col bg-background sm:shadow-float sm:ring-1 sm:ring-border/70 lg:max-w-none lg:bg-transparent lg:shadow-none lg:ring-0">
        <Suspense fallback={<div aria-hidden className="hidden h-16 lg:block" />}>
          <DesktopChrome previewPathname={previewPathname} />
        </Suspense>
        <main
          id="konten"
          className={cn(
            "flex min-w-0 flex-1 flex-col",
            "lg:mx-auto lg:w-full lg:max-w-[1280px] lg:px-4 lg:pt-2",
            "lg:has-[[data-shell-width=narrow]]:max-w-4xl",
            "lg:has-[[data-shell-width=full]]:max-w-none lg:has-[[data-shell-width=full]]:px-0 lg:has-[[data-shell-width=full]]:pt-0",
          )}
        >
          {children}
        </main>
        {/*
         * The chrome reads usePathname(), which is URL data on dynamic routes
         * (/warung/[slug], /orders/[id]). Keeping it behind its own Suspense
         * boundary lets the frame + page stay in the static/App Shell instead of
         * blocking the whole route (Cache Components "instant" validation).
         */}
        <Suspense fallback={<div aria-hidden className="safe-bottom" />}>
          <CustomerChrome previewPathname={previewPathname} />
        </Suspense>
      </div>
    </div>
  );
}

/** lg+ only: sticky top navigation (display:none below lg). */
function DesktopChrome({ previewPathname }: { previewPathname?: string }) {
  const routerPathname = usePathname();
  const pathname = previewPathname ?? routerPathname ?? "/";
  const { order: activeOrder } = useActiveOrder(isCustomerTabRoot(pathname) && !pathname.startsWith("/orders"));
  const showAssistant = !previewPathname && pathname !== "/checkout" && !pathname.startsWith("/checkout/");
  return (
    <>
      <DesktopTopNav pathname={pathname} tabs={CUSTOMER_TABS} />
      {activeOrder && (
        <div className="hidden lg:block">
          <ActiveOrderBar order={activeOrder} className="px-[max(1rem,calc((100vw-1280px)/2+1rem))]" />
        </div>
      )}
      {showAssistant && (
        <AssistantFloatingButton
          mode="customer"
          pathname={pathname}
          className="fixed right-6 bottom-6 z-40 hidden lg:inline-flex"
        />
      )}
    </>
  );
}

/** Bottom spacer + fixed tab bar / floating cart bar, chosen from the current path (phones; hidden on lg+). */
function CustomerChrome({ previewPathname }: { previewPathname?: string }) {
  const routerPathname = usePathname();
  const pathname = previewPathname ?? routerPathname ?? "/";
  const hydrated = useStoresHydrated();
  const cartCount = useCartStore(selectCartCount);
  const showNav = isCustomerTabRoot(pathname);
  const showCart = hydrated && cartCount > 0 && showsCartBar(pathname);
  // The order list itself shows every running order, so the bar stays off there.
  const { order: activeOrder } = useActiveOrder(showNav && !pathname.startsWith("/orders"));
  const showAssistant = !previewPathname && pathname !== "/checkout" && !pathname.startsWith("/checkout/");
  const mobileAssistantBottom =
    showNav && showCart && activeOrder
      ? "bottom-[calc(13.75rem+env(safe-area-inset-bottom))]"
      : showNav && (showCart || activeOrder)
        ? "bottom-[calc(9.25rem+env(safe-area-inset-bottom))]"
        : showNav
          ? "bottom-[calc(5rem+env(safe-area-inset-bottom))]"
          : showCart
            ? "bottom-[calc(5.75rem+env(safe-area-inset-bottom))]"
            : "bottom-[calc(1rem+env(safe-area-inset-bottom))]";

  return (
    <>
      {/* Spacer so the last content clears the fixed bars (replaces padding on <main>). */}
      <div aria-hidden className={cn("shrink-0 lg:hidden", showNav ? "pb-nav" : "safe-bottom")}>
        {showCart && <div className="h-20" />}
        {activeOrder && <div className="h-15" />}
      </div>
      <div aria-hidden className="hidden h-16 shrink-0 lg:block" />

      {showAssistant && (
        <div className={cn("pointer-events-none fixed inset-x-0 z-30 mx-auto flex w-full max-w-md justify-end px-3 lg:hidden", mobileAssistantBottom)}>
          <AssistantFloatingButton mode="customer" pathname={pathname} className="pointer-events-auto h-10 px-3.5 text-xs" />
        </div>
      )}

      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 mx-auto w-full max-w-md lg:hidden">
        {showCart && (
          <div className={cn("pointer-events-auto px-3 pb-2", !showNav && "safe-bottom")}>
            <FloatingCartBar />
          </div>
        )}
        {activeOrder && <ActiveOrderBar order={activeOrder} className="pointer-events-auto" />}
        {showNav && <CustomerBottomNav pathname={pathname} />}
      </div>
    </>
  );
}

function CustomerBottomNav({ pathname }: { pathname: string }) {
  const hydrated = useStoresHydrated();
  const ticketCount = useTicketsStore((s) => Object.keys(s.tickets).length);

  return (
    <nav
      aria-label="Navigasi utama"
      className="safe-bottom pointer-events-auto border-t border-border/70 bg-background/90 backdrop-blur-xl"
    >
      <ul className="grid grid-cols-6 px-1">
        {CUSTOMER_TABS.map(({ href, label, icon: Icon }) => {
          const active = isActiveTab(pathname, href);
          const badge = href === "/orders" && hydrated && ticketCount > 0 ? ticketCount : 0;
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "group flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold outline-none transition-colors",
                  active ? "text-primary" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <span
                  className={cn(
                    "relative inline-flex h-8 w-11 items-center justify-center rounded-full transition-all group-focus-visible:ring-3 group-focus-visible:ring-ring/50",
                    active ? "bg-brand-soft" : "group-active:bg-muted",
                  )}
                >
                  <Icon className={cn("size-5", active && "stroke-[2.4]")} aria-hidden />
                  {badge > 0 && (
                    <span className="absolute top-0 right-2 inline-flex min-w-4 items-center justify-center rounded-full bg-deal px-1 text-[10px] leading-4 font-extrabold text-deal-foreground tabular-nums ring-2 ring-background">
                      {badge}
                    </span>
                  )}
                </span>
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/**
 * Sticky, blurred top bar for customer screens (safe-area aware). On lg+ it is
 * an in-page title row (static, transparent, more top space) under the
 * desktop nav instead of a phone app bar.
 */
export function ShellHeader({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <header
      className={cn(
        "safe-top sticky top-0 z-30 border-b border-border/60 bg-background/95 backdrop-blur-xl",
        "lg:static lg:z-auto lg:border-b-0 lg:bg-transparent lg:backdrop-blur-none",
        className,
      )}
    >
      <div className="px-4 py-3 lg:pt-6 lg:[&_h1]:text-2xl">{children}</div>
    </header>
  );
}
