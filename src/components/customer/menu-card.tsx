"use client";

import { LaukSummary } from "@/components/common/lauk-summary";
import { Money } from "@/components/common/money";
import { LOW_STOCK_THRESHOLD } from "@/components/common/stock-badge";
import { formatClockId } from "@/lib/time";
import { Button } from "@/components/ui/button";
import type { BatchCard } from "@/lib/contracts";
import { cn } from "@/lib/utils";
import type { CartItem, CartMerchant } from "@/stores/cart";
import { QtyStepper, useBatchCartStepper, useDistanceOrigin } from "./bits";
import { FoodThumb } from "./food-thumb";
import { usePriceDropFlash } from "./hooks/use-batch-stream";
import { distanceLine } from "./lib/format";
import { cartItemFromBatch } from "./lib/queries";

export function DynamicPriceMenuCard({
  batch,
  merchant,
  disabled = false,
  disabledLabel = "Tutup",
  showMerchant = false,
  onAdd,
  onOpenDetail,
}: {
  batch: BatchCard;
  merchant: CartMerchant;
  disabled?: boolean;
  disabledLabel?: string;
  /** Adds "warung · distance" (lists that mix warung). */
  showMerchant?: boolean;
  onAdd: (merchant: CartMerchant, item: CartItem) => void;
  /** Opens the menu detail sheet; makes the card body a button "Lihat detail <menu>". */
  onOpenDetail?: () => void;
}) {
  const { qty, lines, onChange } = useBatchCartStepper(batch.batch_id);
  const flash = usePriceDropFlash(batch.batch_id);
  const origin = useDistanceOrigin();
  const soldOut = batch.available_stock <= 0;
  const inactive = soldOut || disabled;
  const listed = batch.contents.length > 0 || batch.lauk_options.length > 0;
  const distance = distanceLine(batch.distance_m, origin, "short");
  const chosenLauk = lines.filter((l) => l.lauk !== null);

  return (
    <article
      className={cn(
        "relative flex gap-3 rounded-3xl bg-card p-3 shadow-soft ring-1 ring-border transition-[box-shadow,background-color] duration-500",
        flash && "bg-deal-soft/60 ring-2 ring-deal",
        inactive && "opacity-75",
        onOpenDetail && "has-[[data-card-body]:focus-visible]:ring-3 has-[[data-card-body]:focus-visible]:ring-ring/50",
      )}
      aria-label={batch.menu_name}
    >
      {onOpenDetail && (
        // Stretched button: the whole card body opens the detail; the add
        // button / stepper sit above it (z-10) with their own action.
        <button
          type="button"
          data-card-body
          onClick={onOpenDetail}
          className="absolute inset-0 z-[1] cursor-pointer rounded-3xl outline-none"
          aria-label={`Lihat detail ${batch.menu_name}`}
        />
      )}
      <FoodThumb
        category={batch.category}
        imageUrl={batch.image_url}
        photo={batch.photo}
        alt={batch.menu_name}
        className={cn("size-26 shrink-0 rounded-2xl", inactive && "grayscale")}
        noPhotoLabel={!soldOut}
      >
        {soldOut && (
          <span className="absolute inset-0 flex items-center justify-center bg-foreground/45 text-xs font-semibold text-background uppercase">
            Habis
          </span>
        )}
      </FoodThumb>

      <div className="flex min-w-0 flex-1 flex-col">
        <h3 className="line-clamp-2 text-[15px] leading-snug font-semibold">{batch.menu_name}</h3>
        {showMerchant && (
          <>
            <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{batch.merchant_name}</p>
            {/* Own line, so a long warung name never clamps the walking distance away. */}
            {distance && <p className="text-xs text-muted-foreground tabular-nums">{distance}</p>}
          </>
        )}
        {listed ? (
          <LaukSummary batch={batch} lines={2} className="mt-1" />
        ) : (
          batch.description && <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{batch.description}</p>
        )}
        {!batch.full_portion && <p className="mt-1 text-xs text-muted-foreground">Porsi lebih kecil</p>}
        {!inactive && (
          <p className="mt-1 text-xs">Ambil sebelum <time dateTime={batch.pickup_end_time}>{formatClockId(batch.pickup_end_time)} WIB</time></p>
        )}
        <div className="mt-auto flex flex-wrap items-end justify-between gap-2 pt-2">
          <div className="min-w-0">
            <Money value={batch.selling_price_idr} className="text-lg font-bold text-deal" />
            {!inactive && batch.available_stock <= LOW_STOCK_THRESHOLD && (
              <p className="text-xs text-muted-foreground">Sisa {batch.available_stock} porsi</p>
            )}
          </div>

          <div className="relative z-10 shrink-0">
            {inactive ? (
              <span className="rounded-full bg-muted px-3 py-2 text-xs font-semibold text-muted-foreground">
                {soldOut ? "Habis" : disabledLabel}
              </span>
            ) : qty > 0 ? (
              <QtyStepper
                value={qty}
                min={0}
                max={Math.min(batch.available_stock, 10)}
                size="sm"
                label={batch.menu_name}
                onChange={onChange}
              />
            ) : (
              <Button
                className="h-10 shrink-0 rounded-full px-4 font-semibold shadow-soft"
                onClick={() => onAdd(merchant, cartItemFromBatch(batch))}
                aria-label={`Tambah ${batch.menu_name} ke keranjang`}
              >
                Tambah
              </Button>
            )}
          </div>
        </div>
        {chosenLauk.length > 0 && (
          <p className="mt-1.5 text-xs text-muted-foreground">
            <span className="font-semibold text-foreground/80">Di keranjang:</span>{" "}
            {chosenLauk.map((l) => `${l.quantity}× ${l.lauk}`).join(", ")}
          </p>
        )}
      </div>
    </article>
  );
}
