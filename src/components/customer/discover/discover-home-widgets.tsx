"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AwardIcon,
  CheckCircle2Icon,
  ChevronRightIcon,
  CoffeeIcon,
  CookieIcon,
  CroissantIcon,
  LeafIcon,
  PackageIcon,
  ShoppingBasketIcon,
  SparklesIcon,
  StoreIcon,
  TicketIcon,
  UtensilsIcon,
  WalletIcon,
  type LucideIcon,
} from "lucide-react";
import { VerifiedBadge } from "@/components/common/verified-badge";
import { badgeLabel, firstName } from "@/components/customer/lib/format";
import { useGlobalStats, useImpactSummary } from "@/components/customer/impact-card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useSession } from "@/hooks/use-session";
import { BUYER_MENU_CATEGORIES, MENU_CATEGORY_LABELS, type MenuCategory, type MerchantSummary } from "@/lib/contracts";
import { formatKg } from "@/lib/impact";
import { formatIdr } from "@/lib/time";
import { cn } from "@/lib/utils";
import { useStoresHydrated } from "@/stores/hydration";
import { useTicketsStore } from "@/stores/tickets";

const PROMO_SLIDES = [
  {
    id: "hemat",
    tag: "Makan Malam Hemat",
    title: "Porsi normal mulai Rp 10.000",
    subtitle: "Menu & lauk jelas dari warung sekitar, ambil sendiri sebelum tutup.",
    cta: "Lihat menu",
    href: "#sec-ceban",
    tone: "from-primary via-primary to-deep",
  },
  {
    id: "ambil-sendiri",
    tag: "100% Ambil Sendiri",
    title: "Tanpa ongkir, margin warung utuh",
    subtitle: "Kunci porsinya sekarang, bayar QRIS atau tunai langsung di warung.",
    cta: "Buka peta",
    href: "/map",
    tone: "from-deep via-primary to-emerald-700",
  },
  {
    id: "dampak",
    tag: "Kurangi Food Waste",
    title: "Setiap porsi selamatkan bumi",
    subtitle: "Pantau gram pangan dan emisi CO₂e yang berhasil kamu cegah.",
    cta: "Lihat dampak",
    href: "/impact",
    tone: "from-emerald-700 via-primary to-teal-700",
  },
] as const;

/** Swipeable promo banner carousel with pagination dots. */
export function DiscoverPromoBanner({ className }: { className?: string }) {
  const [active, setActive] = useState(0);

  return (
    <div className={cn("space-y-2", className)}>
      <div
        className="no-scrollbar flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth"
        onScroll={(e) => {
          const el = e.currentTarget;
          if (el.clientWidth <= 0) return;
          const idx = Math.round(el.scrollLeft / el.clientWidth);
          if (idx !== active && idx >= 0 && idx < PROMO_SLIDES.length) setActive(idx);
        }}
      >
        {PROMO_SLIDES.map((slide) => (
          <Link
            key={slide.id}
            href={slide.href}
            className={cn(
              "relative flex w-full shrink-0 snap-center items-center justify-between gap-3 overflow-hidden rounded-2xl bg-gradient-to-br p-4 text-white shadow-soft outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              slide.tone,
            )}
          >
            <div className="min-w-0 flex-1 space-y-1">
              <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-bold tracking-wide uppercase">
                <SparklesIcon className="size-3" aria-hidden />
                {slide.tag}
              </span>
              <p className="text-base leading-snug font-extrabold">{slide.title}</p>
              <p className="line-clamp-2 text-xs leading-relaxed text-white/85">{slide.subtitle}</p>
            </div>
            <span className="shrink-0 rounded-full bg-amber-300 px-3 py-1.5 text-xs font-bold text-slate-900 shadow-sm">
              {slide.cta}
            </span>
          </Link>
        ))}
      </div>
      <div className="flex items-center justify-center gap-1.5" aria-hidden>
        {PROMO_SLIDES.map((slide, idx) => (
          <span
            key={slide.id}
            className={cn(
              "h-1.5 rounded-full transition-all",
              idx === active ? "w-4 bg-primary" : "w-1.5 bg-border",
            )}
          />
        ))}
      </div>
    </div>
  );
}

/** Greeting + level card + 2-column summary strip (mobile home layout). */
export function DiscoverUserCard({ className }: { className?: string }) {
  const session = useSession();
  const impact = useImpactSummary(Boolean(session.user));
  const hydrated = useStoresHydrated();
  const ticketCount = useTicketsStore((s) => Object.keys(s.tickets).length);

  if (session.isLoading) {
    return <Skeleton className={cn("h-36 w-full rounded-2xl", className)} />;
  }

  const name = session.user ? firstName(session.user.full_name) || "kamu" : "Tamu";
  const d = impact.data;
  const tier = d ? badgeLabel(d.badge_tier) : "Mulai Hemat";
  const savedMoney = d ? formatIdr(d.total_money_saved_idr) : "Rp 0";
  const savedOrders = d ? `${d.completed_orders} porsi` : "0 porsi";

  return (
    <div className={cn("space-y-2.5", className)}>
      <Link
        href={session.user ? "/impact" : "/auth/login"}
        className="group block overflow-hidden rounded-2xl bg-card shadow-soft ring-1 ring-border outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <div className="flex items-center gap-3 bg-gradient-to-r from-primary to-deep px-4 py-3 text-white">
          <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-white/20 ring-2 ring-white/30">
            <AwardIcon className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs text-white/85">Hi, {name}</p>
            <p className="text-sm font-bold">{tier}</p>
          </div>
          <ChevronRightIcon className="size-4 shrink-0 opacity-85 transition-transform group-hover:translate-x-0.5" aria-hidden />
        </div>
        <div className="flex items-center justify-between gap-2 bg-card px-4 py-2 text-xs text-muted-foreground">
          {session.user ? (
            <span>
              {d && d.completed_orders > 0
                ? `Sudah menyelamatkan ${formatKg(d.total_food_saved_grams)} makanan!`
                : "Kunci porsi pertamamu malam ini untuk naik level!"}
            </span>
          ) : (
            <span>Masuk untuk pantau penghematan &amp; level penyelamatmu</span>
          )}
        </div>
      </Link>

      <div className="grid grid-cols-2 divide-x divide-border overflow-hidden rounded-2xl bg-card shadow-soft ring-1 ring-border">
        <Link href="/impact" className="flex items-center gap-2.5 px-3.5 py-2.5 transition-colors hover:bg-muted/50">
          <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300">
            <WalletIcon className="size-4" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="truncate text-[11px] text-muted-foreground">Total Hemat</p>
            <p className="truncate text-xs font-bold tabular-nums">{savedMoney}</p>
          </div>
        </Link>
        <Link href="/orders" className="flex items-center gap-2.5 px-3.5 py-2.5 transition-colors hover:bg-muted/50">
          <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-soft text-primary">
            <TicketIcon className="size-4" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="truncate text-[11px] text-muted-foreground">
              {hydrated && ticketCount > 0 ? "Tiket Aktif" : "Terselamatkan"}
            </p>
            <p className="truncate text-xs font-bold tabular-nums">
              {hydrated && ticketCount > 0 ? `${ticketCount} Tiket` : savedOrders}
            </p>
          </div>
        </Link>
      </div>
    </div>
  );
}

const CATEGORY_META: Record<
  MenuCategory,
  { icon: LucideIcon; tint: string }
> = {
  MAKANAN_BERAT: { icon: UtensilsIcon, tint: "bg-orange-50 text-orange-600 dark:bg-orange-950/60 dark:text-orange-300" },
  MAKANAN_RINGAN: { icon: CookieIcon, tint: "bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-300" },
  MAKANAN_VEGAN: { icon: LeafIcon, tint: "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-300" },
  MINUMAN: { icon: CoffeeIcon, tint: "bg-sky-50 text-sky-600 dark:bg-sky-950/60 dark:text-sky-300" },
  ROTI_PASTRY: { icon: CroissantIcon, tint: "bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-300" },
  BAHAN_MAKANAN: { icon: ShoppingBasketIcon, tint: "bg-lime-50 text-lime-700 dark:bg-lime-950/60 dark:text-lime-300" },
  MYSTERY_BAG: { icon: PackageIcon, tint: "bg-muted text-muted-foreground" },
};

/** 4-column icon category grid matching the reference mobile home layout. */
export function CategoryIconGrid({
  value,
  onChange,
  className,
}: {
  value: MenuCategory | null;
  onChange: (value: MenuCategory | null) => void;
  className?: string;
}) {
  const items: { key: MenuCategory | null; label: string; icon: LucideIcon; tint: string }[] = [
    { key: null, label: "Semua", icon: SparklesIcon, tint: "bg-brand-soft text-primary" },
    ...BUYER_MENU_CATEGORIES.map((c) => ({
      key: c,
      label: MENU_CATEGORY_LABELS[c],
      icon: CATEGORY_META[c].icon,
      tint: CATEGORY_META[c].tint,
    })),
  ];

  return (
    <section aria-label="Kategori" className={cn("space-y-2.5", className)}>
      <h2 className="text-sm font-bold">Kategori</h2>
      <div role="radiogroup" aria-label="Kategori" className="grid grid-cols-4 gap-2.5">
        {items.map(({ key, label, icon: Icon, tint }) => {
          const active = value === key;
          return (
            <button
              key={key ?? "all"}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(active && key !== null ? null : key)}
              className="group flex flex-col items-center gap-1.5 text-center outline-none"
            >
              <span
                className={cn(
                  "inline-flex size-14 items-center justify-center rounded-2xl bg-card shadow-soft ring-1 transition-all group-focus-visible:ring-3 group-focus-visible:ring-ring/50",
                  active ? "ring-2 ring-primary bg-brand-soft/60" : "ring-border group-hover:bg-muted/60",
                )}
              >
                <span className={cn("inline-flex size-9 items-center justify-center rounded-xl", tint)}>
                  <Icon className="size-5" aria-hidden />
                </span>
              </span>
              <span
                className={cn(
                  "line-clamp-2 text-[11px] leading-tight font-medium",
                  active ? "font-bold text-primary" : "text-foreground/85",
                )}
              >
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** Compact horizontal row of nearby warung tiles ("Penjual terdekat"). */
export function NearbyMerchantStrip({ merchants }: { merchants: MerchantSummary[] }) {
  if (merchants.length === 0) return null;
  const shown = merchants.slice(0, 10);

  return (
    <section aria-labelledby="sec-merchant-strip" className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 id="sec-merchant-strip" className="text-base font-bold leading-snug">
            Penjual terdekat
          </h2>
        </div>
        <a
          href="#sec-near"
          className="inline-flex h-7 items-center rounded-full bg-brand-soft px-3 text-xs font-semibold text-primary hover:bg-primary/15"
        >
          Semua
        </a>
      </div>
      <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 lg:mx-0 lg:px-0">
        {shown.map((m) => (
          <Link
            key={m.id}
            href={`/warung/${m.slug}`}
            className="group flex w-20 shrink-0 snap-start flex-col items-center gap-1.5 text-center outline-none"
          >
            <div className="relative flex size-18 items-center justify-center rounded-2xl bg-card shadow-soft ring-1 ring-border transition-transform group-hover:-translate-y-0.5 group-focus-visible:ring-3 group-focus-visible:ring-ring/50">
              <StoreIcon className="size-7 text-primary" aria-hidden />
              {m.is_verified && (
                <span className="absolute -right-1 -bottom-1 rounded-full bg-card p-0.5 shadow-sm">
                  <VerifiedBadge compact />
                </span>
              )}
            </div>
            <p className="line-clamp-2 text-[11px] leading-tight font-semibold text-foreground/90">{m.name}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}

/** Platform-wide impact card at the bottom of /discover, inspired by the reference footer card. */
export function GlobalImpactFooterCard() {
  const stats = useGlobalStats();
  const s = stats.data;

  return (
    <section aria-label="Dampak platform" className="rounded-3xl bg-card p-4 shadow-soft ring-1 ring-border">
      <div className="flex items-center gap-4">
        <div className="flex size-20 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-primary">
          <CheckCircle2Icon className="size-10" aria-hidden />
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <div>
            <p className="text-base font-extrabold tabular-nums">
              {s ? formatKg(s.total_food_saved_grams) : "—"}
            </p>
            <p className="text-[11px] text-muted-foreground">Pangan terselamatkan</p>
          </div>
          <div>
            <p className="text-base font-extrabold tabular-nums">
              {s ? `${s.active_merchants.toLocaleString("id-ID")} warung` : "—"}
            </p>
            <p className="text-[11px] text-muted-foreground">Penjual aktif ikut menyelamatkan</p>
          </div>
          <div>
            <p className="text-base font-extrabold tabular-nums">
              {s ? `${formatKg(s.total_co2_avoided_grams)} CO₂e` : "—"}
            </p>
            <p className="text-[11px] text-muted-foreground">Emisi berhasil dicegah</p>
          </div>
        </div>
      </div>
      <Button asChild variant="outline" className="mt-4 h-10 w-full rounded-full border-primary/40 font-semibold text-primary hover:bg-brand-soft">
        <Link href="/impact">Lihat selengkapnya</Link>
      </Button>
    </section>
  );
}
