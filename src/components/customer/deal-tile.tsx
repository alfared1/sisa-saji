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
          className="aspect-[2/1] w-full"
          noPhotoLabel
        />
        <div className="p-3">
          <h3 className="line-clamp-2 text-base leading-snug font-semibold">{batch.menu_name}</h3>
          {batch.contents.length || batch.lauk_options.length ? (
            <LaukSummary batch={batch} lines={2} className="mt-1" />
          ) : (
            batch.description && <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{batch.description}</p>
          )}
          {!batch.full_portion && <p className="text-xs text-muted-foreground">Porsi lebih kecil</p>}
          <p className="mt-2 truncate text-xs text-muted-foreground">{batch.merchant_name}</p>
          {distance && <p className="text-xs text-muted-foreground">{distance}</p>}
          <p className="mt-1 text-xs">Ambil sebelum <time dateTime={batch.pickup_end_time}>{formatClockId(batch.pickup_end_time)} WIB</time></p>
          <div className="mt-2 flex min-h-11 flex-col justify-center pr-11">
            <Money value={batch.selling_price_idr} className="text-lg font-bold text-deal" />
            {batch.available_stock <= LOW_STOCK_THRESHOLD && (
              <span className="text-xs text-muted-foreground">Sisa {batch.available_stock} porsi</span>
            )}
          </div>
        </div>
      </Body>
      <button
        type="button"
        onClick={() => onAdd(cartMerchantFromBatch(batch), cartItemFromBatch(batch))}
        className={cn(
          "absolute right-2.5 bottom-3 z-20 inline-flex size-11 items-center justify-center rounded-full shadow-card ring-4 ring-card transition-transform outline-none active:scale-90 focus-visible:ring-ring/50",
          added ? "bg-brand-strong text-primary-foreground" : "bg-primary text-primary-foreground",
        )}
        aria-label={added ? `${batch.menu_name} sudah di keranjang, tambah lagi` : `Tambah ${batch.menu_name} ke keranjang`}
      >
        {added ? <CheckIcon className="size-5" /> : <PlusIcon className="size-5" />}
      </button>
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
