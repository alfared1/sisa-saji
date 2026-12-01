import { randomInt } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/db/client";
import { merchants, surplusBatches, users } from "@/db/schema";
import { DEMO_MERCHANT_SLUG } from "@/db/seed/data";
import {
  DELIVERY_BASE_FEE_IDR,
  DELIVERY_DEFAULT_FEE_IDR,
  DELIVERY_MAX_FEE_IDR,
  PLATFORM_COMMISSION_DEFAULT_IDR,
} from "@/lib/constants";
import { CheckoutBody } from "@/lib/contracts";
import { calculateDeliveryFeeIdr } from "@/lib/pricing/order-totals";
import { ApiError } from "@/server/http";
import { checkout } from "@/server/services/orders/checkout";
import { completeDelivery, dispatchDelivery } from "@/server/services/orders/delivery";
import { simulatePayment } from "@/server/services/orders/orders";
import { reseed, testDb } from "../helpers/db";
import { TEST_PAYMENT_WEBHOOK_SECRET, TEST_PICKUP_QR_SECRET } from "../setup/constants";

let db: Db;
let close: () => Promise<void>;
let demoMerchant: typeof merchants.$inferSelect;

beforeAll(async () => {
  ({ db, close } = testDb());
  await reseed(db);
  [demoMerchant] = await db.select().from(merchants).where(eq(merchants.slug, DEMO_MERCHANT_SLUG));
});
afterAll(async () => close());

async function newCustomer(name = "Pembeli Delivery") {
  const [u] = await db
    .insert(users)
    .values({ fullName: name, phoneNumber: `+62898${String(randomInt(0, 10 ** 8)).padStart(8, "0")}` })
    .returning();
  return u;
}

describe("delivery fulfillment & ongkir", () => {
  it("computes distance-based delivery fees", () => {
    expect(calculateDeliveryFeeIdr(null)).toBe(DELIVERY_DEFAULT_FEE_IDR);
    expect(calculateDeliveryFeeIdr(500)).toBe(DELIVERY_BASE_FEE_IDR);
    expect(calculateDeliveryFeeIdr(1000)).toBe(DELIVERY_BASE_FEE_IDR);
    expect(calculateDeliveryFeeIdr(2000)).toBe(4500);
    expect(calculateDeliveryFeeIdr(25_000)).toBe(DELIVERY_MAX_FEE_IDR);
  });

  it("validates delivery_address only when fulfillment_method is DELIVERY", () => {
    const pickup = CheckoutBody.safeParse({
      merchant_id: demoMerchant.id,
      items: [{ batch_id: demoMerchant.id, quantity: 1 }],
      fulfillment_method: "PICKUP",
    });
    expect(pickup.success).toBe(true);

    const badDelivery = CheckoutBody.safeParse({
      merchant_id: demoMerchant.id,
      items: [{ batch_id: demoMerchant.id, quantity: 1 }],
      fulfillment_method: "DELIVERY",
      delivery_address: "abc",
    });
    expect(badDelivery.success).toBe(false);

    const goodDelivery = CheckoutBody.safeParse({
      merchant_id: demoMerchant.id,
      items: [{ batch_id: demoMerchant.id, quantity: 1 }],
      fulfillment_method: "DELIVERY",
      delivery_address: "Kos Melati No. 12, Babakan",
    });
    expect(goodDelivery.success).toBe(true);
  });

  it("runs full DELIVERY lifecycle: checkout -> pay -> dispatch -> complete", async () => {
    const buyer = await newCustomer();
    const [batch] = await db
      .select()
      .from(surplusBatches)
      .where(and(eq(surplusBatches.merchantId, demoMerchant.id), eq(surplusBatches.status, "ACTIVE")))
      .limit(1);
    expect(batch).toBeTruthy();
    const now = new Date(batch.pickupEndTime.getTime() - 60 * 60_000);

    const walletBefore = demoMerchant.walletBalanceIdr;
    const created = await checkout(db, {
      userId: buyer.id,
      pickupQrSecret: TEST_PICKUP_QR_SECRET,
      now,
      input: CheckoutBody.parse({
        merchant_id: demoMerchant.id,
        items: [{ batch_id: batch.id, quantity: 1 }],
        fulfillment_method: "DELIVERY",
        delivery_address: "Kos Melati No. 12, Dramaga",
        delivery_notes: "Titip di pos satpam",
        delivery_lat: demoMerchant.latitude,
        delivery_lng: demoMerchant.longitude,
        payment_method: "QRIS",
        uses_own_lunchbox: true,
      }),
    });

    expect(created.fulfillment_method).toBe("DELIVERY");
    expect(created.uses_own_lunchbox).toBe(false);
    expect(created.delivery_fee_idr).toBe(DELIVERY_BASE_FEE_IDR);
    expect(created.delivery_address).toBe("Kos Melati No. 12, Dramaga");
    expect(created.delivery_notes).toBe("Titip di pos satpam");
    expect(created.total_customer_paid_idr).toBe(
      created.subtotal_recovery_idr + PLATFORM_COMMISSION_DEFAULT_IDR + DELIVERY_BASE_FEE_IDR,
    );
    expect(created.net_merchant_payout_idr).toBe(created.subtotal_recovery_idr);

    const paid = await simulatePayment(db, {
      orderId: created.id,
      userId: buyer.id,
      webhookSecret: TEST_PAYMENT_WEBHOOK_SECRET,
      now,
    });
    expect(paid.status).toBe("READY_FOR_PICKUP");

    const dispatched = await dispatchDelivery(db, {
      merchantId: demoMerchant.id,
      orderId: created.id,
      now,
    });
    expect(dispatched.status).toBe("OUT_FOR_DELIVERY");
    expect(dispatched.courier?.name).toBeTruthy();
    expect(dispatched.dispatched_at).toBeTruthy();

    const completed = await completeDelivery(db, {
      orderId: created.id,
      userId: buyer.id,
      merchantId: null,
      now,
    });
    expect(completed.status).toBe("COMPLETED");
    expect(completed.delivered_at).toBeTruthy();

    const [updatedMerchant] = await db.select().from(merchants).where(eq(merchants.id, demoMerchant.id));
    expect(updatedMerchant.walletBalanceIdr).toBe(walletBefore + created.net_merchant_payout_idr);
  });

  it("refuses dispatchDelivery on a PICKUP order", async () => {
    const buyer = await newCustomer("Pembeli Pickup");
    const [batch] = await db
      .select()
      .from(surplusBatches)
      .where(and(eq(surplusBatches.merchantId, demoMerchant.id), eq(surplusBatches.status, "ACTIVE")))
      .limit(1);
    const now = new Date(batch.pickupEndTime.getTime() - 60 * 60_000);

    const created = await checkout(db, {
      userId: buyer.id,
      pickupQrSecret: TEST_PICKUP_QR_SECRET,
      now,
      input: CheckoutBody.parse({
        merchant_id: demoMerchant.id,
        items: [{ batch_id: batch.id, quantity: 1 }],
        fulfillment_method: "PICKUP",
        payment_method: "QRIS",
      }),
    });
    await simulatePayment(db, {
      orderId: created.id,
      userId: buyer.id,
      webhookSecret: TEST_PAYMENT_WEBHOOK_SECRET,
      now,
    });

    await expect(
      dispatchDelivery(db, { merchantId: demoMerchant.id, orderId: created.id }),
    ).rejects.toBeInstanceOf(ApiError);
  });
});
