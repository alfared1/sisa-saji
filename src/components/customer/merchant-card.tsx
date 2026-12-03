"use client";

import Link from "next/link";
import { BadgeCheckIcon, ChevronRightIcon, MapPinIcon } from "lucide-react";
import { CountdownBadge } from "@/components/common/countdown-badge";
import { DiscountBadge } from "@/components/common/discount-badge";
import { StockBadge } from "@/components/common/stock-badge";
import { PilotBadge } from "@/components/common/pilot-badge";
import { TrustBadges } from "@/components/common/trust-badges";
import { VerifiedBadge } from "@/components/common/verified-badge";
import type { MerchantSummary } from "@/lib/contracts";
import { formatIdr } from "@/lib/time";
import { cn } from "@/lib/utils";
import { RatingLine, useDistanceOrigin } from "./bits";
import { FoodThumb } from "./food-thumb";
import { distanceLine, formatDistance } from "./lib/format";

type MerchantCardData = Pick<
  MerchantSummary,
  | "slug"
  | "name"
  | "category"
  | "address"
  | "distance_m"
  | "is_verified"
  | "rating_avg"
  | "total_reviews"
  | "logo_url"
  | "max_discount_pct"
  | "min_price_idr"
  | "total_available_stock"
  | "closes_at"
> & { batches?: MerchantSummary["batches"]; is_pilot?: boolean; trust?: MerchantSummary["trust"] };

/**
 * MerchantCard: a warung in "Mitra Terdekat" and the map preview sheet. Rating from reviews
 * ("Belum ada ulasan" without any), the hygiene and portion chips once enough reviews
 * answered them, walking distance, stock and the closing countdown.
 */
export function MerchantCard({
  merchant,
  variant = "list",
  className,
}: {
  merchant: MerchantCardData;
  variant?: "list" | "sheet";
  className?: string;
}) {
  const soldOut = merchant.total_available_stock <= 0;
  const origin = useDistanceOrigin();
  const distance = distanceLine(merchant.distance_m, origin, "short");
  const menuPreview = merchant.batches
    ?.filter((b) => b.available_stock > 0)
    .slice(0, 3)
    .map((b) => b.menu_name)
    .join(" · ");

  return (
    <Link
      href={`/warung/${merchant.slug}`}
      className={cn(
        "group flex gap-3 rounded-3xl transition-all outline-none focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.99]",
        // The sheet variant sits flat inside the map preview, which is already a card.
        variant === "list" && "bg-card p-3 shadow-soft ring-1 ring-border hover:shadow-card",
        soldOut && "opacity-70",
        className,
      )}
      aria-label={`${merchant.name}${merchant.distance_m !== null ? `, ${formatDistance(merchant.distance_m)}` : ""}`}
    >
      <FoodThumb
        category={merchant.category}
        imageUrl={merchant.logo_url}
        alt=""
        sampleLabel={menuPreview || merchant.name}
        className={cn("shrink-0 rounded-2xl", variant === "sheet" ? "size-20" : "size-[4.5rem]", soldOut && "grayscale")}
      />

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1">
          <h3 className="truncate text-[15px] font-semibold">{merchant.name}</h3>
          {merchant.is_verified &&
            (variant === "sheet" ? (
              // Static icon, not the tooltip badge: the preview sheet focuses its first control on open.
              <BadgeCheckIcon
                className="size-4 shrink-0 text-brand-strong"
                aria-label="Penjual Terverifikasi"
                role="img"
              />
            ) : (
              <VerifiedBadge compact />
            ))}
        </div>
        {merchant.is_pilot && <PilotBadge className="mt-1" />}
        <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
          <RatingLine avg={merchant.rating_avg} count={merchant.total_reviews} />
          {distance && (
            <>
              <span aria-hidden>·</span>
              <span className="inline-flex items-center gap-1">
                <MapPinIcon className="size-3.5" aria-hidden />
                {distance}
              </span>
            </>
          )}
        </p>
        {merchant.trust && <TrustBadges trust={merchant.trust} variant="short" className="mt-1.5 gap-1" />}
        {menuPreview && variant === "sheet" && (
          <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">{menuPreview}</p>
        )}
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <StockBadge available={merchant.total_available_stock} />
          {!soldOut && merchant.closes_at && <CountdownBadge endIso={merchant.closes_at} />}
        </div>
        {!soldOut && (merchant.min_price_idr > 0 || merchant.max_discount_pct > 0) && (
          // Badge sits here (not on the 72 px thumb) so "Diskon Kilat s/d 70%" is never clipped.
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
            {merchant.min_price_idr > 0 && (
              <p className="text-xs text-muted-foreground">
                Mulai <span className="font-extrabold text-foreground tabular-nums">{formatIdr(merchant.min_price_idr)}</span>
              </p>
            )}
            {merchant.max_discount_pct > 0 && (
              <DiscountBadge pct={merchant.max_discount_pct} endIso={merchant.closes_at} upTo size="sm" />
            )}
          </div>
        )}
      </div>
      <ChevronRightIcon className="size-5 shrink-0 self-center text-muted-foreground transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}
