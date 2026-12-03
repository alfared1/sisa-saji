"use client";

import { useState } from "react";
import type { BatchPhotoMeta, MenuCategory } from "@/lib/contracts";
import { cn } from "@/lib/utils";
import { resolveSampleFoodPhoto } from "./food-samples";

/**
 * Tonight's batch photo, else the menu photo, else a crisp menu-matched sample photo
 * from public/food-samples/. A photo that fails to load (a demo photo past its hour,
 * a batch that just ended, a changed session) falls back to the next source instead of a
 * broken image.
 *
 * A PhotoBadge must only show while the batch photo itself is on screen: pass the overlay
 * badge as `photoOverlay` (rendered only then), and use `onPhotoError` to hide a badge
 * rendered elsewhere (the "line" variant). Never badge `imageUrl` or sample photos.
 */
export function FoodThumb({
  category,
  imageUrl,
  photo,
  alt,
  sampleLabel,
  noPhotoLabel: _noPhotoLabel = false,
  photoOverlay,
  onPhotoError,
  className,
  children,
}: {
  category: MenuCategory;
  imageUrl?: string | null;
  photo?: BatchPhotoMeta | null;
  alt: string;
  /** Optional hint (menu or warung name) when `alt` is intentionally empty for screen readers. */
  sampleLabel?: string;
  /** Retained for caller compatibility; sample dishes render crisp without an overlay. */
  noPhotoLabel?: boolean;
  photoOverlay?: React.ReactNode;
  onPhotoError?: () => void;
  className?: string;
  children?: React.ReactNode;
}) {
  void _noPhotoLabel;
  const [failed, setFailed] = useState<readonly string[]>([]);
  const src = [photo?.url, imageUrl].find((u): u is string => Boolean(u) && !failed.includes(u as string));
  const showingPhoto = Boolean(photo) && src === photo?.url;
  const sampleSrc = resolveSampleFoodPhoto(sampleLabel || alt, category);

  return (
    <div className={cn("relative isolate overflow-hidden bg-food", className)}>
      {src ? (
        // Batch photos come from the API and menu photos from arbitrary hosts; a plain <img>
        // avoids next/image domain config.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={src}
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          onError={() => {
            setFailed((f) => (f.includes(src) ? f : [...f, src]));
            if (src === photo?.url) onPhotoError?.();
          }}
          className="absolute inset-0 size-full object-cover"
        />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={sampleSrc}
          alt={alt}
          aria-hidden={alt ? undefined : true}
          loading="lazy"
          decoding="async"
          className="absolute inset-0 size-full object-cover"
        />
      )}
      {showingPhoto && photoOverlay}
      {children}
    </div>
  );
}
