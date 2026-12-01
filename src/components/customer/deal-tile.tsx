"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { CheckIcon, PlusIcon } from "lucide-react";
import { LaukSummary } from "@/components/common/lauk-summary";
import { Money } from "@/components/common/money";
import { LOW_STOCK_THRESHOLD } from "@/components/common/stock-badge";
import { formatClockId } from "@/lib/time";
import type { BatchCard } from "@/lib/contracts";
import { cn } from "@/lib/utils";
import { selectCartQuantityFor, useCartStore, type CartItem, type CartMerchant } from "@/stores/cart";
import { useStoresHydrated } from "@/stores/hydration";
import { useDistanceOrigin } from "./bits";
import { FoodThumb } from "./food-thumb";
import { usePriceDropFlash } from "./hooks/use-batch-stream";
import { distanceLine } from "./lib/format";
import { cartItemFromBatch, cartMerchantFromBatch } from "./lib/queries";

export function DealTile({
  batch,
  onAdd,
  onOpenDetail,
  width = "w-44",
}: {
  batch: BatchCard;
  onAdd: (merchant: CartMerchant, item: CartItem) => void;
  /** Opens the menu detail sheet instead of navigating to the warung page. */
  onOpenDetail?: () => void;
  width?: string;
}) {
  const hydrated = useStoresHydrated();
  const inCart = useCartStore(selectCartQuantityFor(batch.batch_id));
  const flash = usePriceDropFlash(batch.batch_id);
  const origin = useDistanceOrigin();
  const added = hydrated && inCart > 0;
  const distance = distanceLine(batch.distance_m, origin, "short");

  return (
    <article
      className={cn(
        "group relative shrink-0 snap-start overflow-hidden rounded-3xl bg-card shadow-soft ring-1 ring-border transition-shadow duration-500",
        flash && "ring-2 ring-deal",
        onOpenDetail && "has-[[data-card-body]:focus-visible]:ring-3 has-[[data-card-body]:focus-visible]:ring-ring/50",
        width,
      )}
    >
      {onOpenDetail ? (
        // Stretched button over the tile body; the add button sits above it.
        <button
          type="button"
          data-card-body
          onClick={onOpenDetail}
          className="absolute inset-0 z-10 cursor-pointer rounded-3xl outline-none"
          aria-label={`Lihat detail ${batch.menu_name}`}
        />
      ) : null}
      <Body
        href={onOpenDetail ? null : `/warung/${batch.merchant_slug}`}
        label={`${batch.menu_name} di ${batch.merchant_name}`}
      >
        <FoodThumb
          category={batch.category}
          imageUrl={batch.image_url}
          photo={batch.photo}
          alt={batch.menu_name}
          className="aspect-[4/3] w-full"
          noPhotoLabel
        >
          {distance && (
            <span className="absolute right-2 bottom-2 rounded-md bg-card/90 px-1.5 py-0.5 text-[10px] font-bold text-foreground tabular-nums shadow-xs backdrop-blur-xs">
              {distance}
            </span>
          )}
          {flash && (
            <span className="absolute top-2 right-2 animate-float-up rounded-full bg-deal px-2 py-1 text-[10px] font-semibold text-deal-foreground">
              Harga turun!
            </span>
          )}
        </FoodThumb>
        <div className="flex flex-1 flex-col space-y-1 p-3">
          <p
            className={cn(
              "truncate text-[11px] leading-tight font-semibold",
              batch.available_stock <= LOW_STOCK_THRESHOLD ? "text-urgent" : "text-primary",
            )}
          >
            {batch.available_stock <= LOW_STOCK_THRESHOLD
              ? `Hampir habis · Sisa ${batch.available_stock}`
              : `${batch.available_stock} tersedia`}
          </p>
          <h3 className="line-clamp-2 text-[13px] leading-snug font-bold">{batch.menu_name}</h3>
          <p className="line-clamp-1 text-[11px] text-muted-foreground">{batch.merchant_name}</p>
          {batch.contents.length || batch.lauk_options.length ? (
            <LaukSummary batch={batch} lines={1} className="text-[11px]" />
          ) : (
            batch.description && <p className="line-clamp-1 text-[11px] text-muted-foreground">{batch.description}</p>
          )}
          <p className="truncate text-[11px] text-muted-foreground">
            Ambil sebelum <time dateTime={batch.pickup_end_time}>{formatClockId(batch.pickup_end_time)} WIB</time>
          </p>
          <div className="flex items-end justify-between gap-2 pt-1.5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1">
                {batch.discount_pct > 0 && (
                  <span className="rounded bg-deal-soft px-1.5 py-0.5 text-[10px] font-bold text-deal tabular-nums">
                    {batch.discount_pct}%
                  </span>
                )}
                {batch.original_price_idr > batch.selling_price_idr && (
                  <Money value={batch.original_price_idr} className="text-[11px] text-muted-foreground line-through" />
                )}
              </div>
              <Money value={batch.selling_price_idr} className="block truncate text-base font-extrabold text-foreground" />
            </div>
            <button
              type="button"
              onClick={() => onAdd(cartMerchantFromBatch(batch), cartItemFromBatch(batch))}
              className={cn(
                "relative z-20 inline-flex size-9 shrink-0 items-center justify-center rounded-full shadow-card transition-transform outline-none active:scale-90 focus-visible:ring-3 focus-visible:ring-ring/50",
                added ? "bg-brand-strong text-primary-foreground" : "bg-primary text-primary-foreground",
              )}
              aria-label={added ? `${batch.menu_name} sudah di keranjang, tambah lagi` : `Tambah ${batch.menu_name} ke keranjang`}
            >
              {added ? <CheckIcon className="size-4" /> : <PlusIcon className="size-4" />}
            </button>
          </div>
        </div>
      </Body>
    </article>
  );
}

/** Tile body: a link to the warung, or a plain block under the detail button. */
function Body({ href, label, children }: { href: string | null; label: string; children: ReactNode }) {
  if (href === null) return <div>{children}</div>;
  return (
    <Link
      href={href}
      className="block outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      aria-label={label}
    >
      {children}
    </Link>
  );
}
