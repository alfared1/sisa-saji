/**
 * Order money & impact math, shared by checkout (Phase 3) and the seeder.
 *
 * Money flow (blueprint §1.1.B.4):
 *   customer pays = recovery subtotal + platform fee − voucher
 *   merchant gets = recovery subtotal (vouchers are platform-funded)
 *   platform keeps = platform fee − voucher
 */
import {
  DELIVERY_BASE_DISTANCE_M,
  DELIVERY_BASE_FEE_IDR,
  DELIVERY_DEFAULT_FEE_IDR,
  DELIVERY_MAX_FEE_IDR,
  DELIVERY_PER_KM_FEE_IDR,
  PLATFORM_COMMISSION_DEFAULT_IDR,
} from "@/lib/constants";
import type { PaymentMethod } from "@/lib/contracts";
import { co2GramsFromFoodGrams } from "@/lib/impact";

/** Great-circle distance in meters between two WGS84 coordinates. */
export function haversineDistanceM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6_371_000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

/** Distance-based delivery fee (rounded to Rp 500, capped at DELIVERY_MAX_FEE_IDR). */
export function calculateDeliveryFeeIdr(distanceM: number | null | undefined): number {
  if (distanceM === null || distanceM === undefined || !Number.isFinite(distanceM) || distanceM < 0) {
    return DELIVERY_DEFAULT_FEE_IDR;
  }
  if (distanceM <= DELIVERY_BASE_DISTANCE_M) return DELIVERY_BASE_FEE_IDR;
  const extraKm = (distanceM - DELIVERY_BASE_DISTANCE_M) / 1000;
  const extraFee = Math.ceil((extraKm * DELIVERY_PER_KM_FEE_IDR) / 500) * 500;
  return Math.min(DELIVERY_MAX_FEE_IDR, DELIVERY_BASE_FEE_IDR + extraFee);
}

/**
 * Service fee for a payment method. "Bayar di warung" (cash at pickup, any warung) pays no
 * fee: the platform cannot collect it from cash. Those tickets also take no voucher.
 */
export function serviceFeeFor(method: PaymentMethod): number {
  return method === "BAYAR_DI_WARUNG" ? 0 : PLATFORM_COMMISSION_DEFAULT_IDR;
}

export interface OrderLineInput {
  quantity: number;
  unitOriginalPriceIdr: number;
  unitSellingPriceIdr: number;
  portionWeightGrams: number;
}

export interface OrderTotals {
  subtotalOriginalIdr: number;
  subtotalRecoveryIdr: number;
  voucherDiscountIdr: number;
  platformCommissionIdr: number;
  deliveryFeeIdr: number;
  totalCustomerPaidIdr: number;
  netMerchantPayoutIdr: number;
  /** What the customer saved versus normal prices. */
  moneySavedIdr: number;
  totalFoodSavedGrams: number;
  totalCo2AvoidedGrams: number;
}

export function computeOrderTotals(
  lines: OrderLineInput[],
  opts: { voucherDiscountIdr?: number; platformCommissionIdr?: number; deliveryFeeIdr?: number } = {},
): OrderTotals {
  if (lines.length === 0) throw new Error("Order must contain at least one item");
  for (const l of lines) {
    if (!Number.isInteger(l.quantity) || l.quantity <= 0) throw new Error("Invalid quantity");
  }

  const subtotalOriginalIdr = lines.reduce((s, l) => s + l.quantity * l.unitOriginalPriceIdr, 0);
  const subtotalRecoveryIdr = lines.reduce((s, l) => s + l.quantity * l.unitSellingPriceIdr, 0);
  const platformCommissionIdr = opts.platformCommissionIdr ?? PLATFORM_COMMISSION_DEFAULT_IDR;
  const deliveryFeeIdr = Math.max(0, opts.deliveryFeeIdr ?? 0);
  // A voucher can cover at most the recovery subtotal (the fee and delivery are always paid).
  const voucherDiscountIdr = Math.min(Math.max(0, opts.voucherDiscountIdr ?? 0), subtotalRecoveryIdr);
  const totalFoodSavedGrams = lines.reduce((s, l) => s + l.quantity * l.portionWeightGrams, 0);

  return {
    subtotalOriginalIdr,
    subtotalRecoveryIdr,
    voucherDiscountIdr,
    platformCommissionIdr,
    deliveryFeeIdr,
    totalCustomerPaidIdr: subtotalRecoveryIdr + platformCommissionIdr + deliveryFeeIdr - voucherDiscountIdr,
    netMerchantPayoutIdr: subtotalRecoveryIdr,
    moneySavedIdr: subtotalOriginalIdr - subtotalRecoveryIdr + voucherDiscountIdr,
    totalFoodSavedGrams,
    totalCo2AvoidedGrams: co2GramsFromFoodGrams(totalFoodSavedGrams),
  };
}
