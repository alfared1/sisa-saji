/**
 * Delivery fulfillment actions (ShopeeFood / GoFood style):
 *  - dispatchDelivery: merchant assigns courier and marks PAID / READY_FOR_PICKUP -> OUT_FOR_DELIVERY
 *  - completeDelivery: merchant or customer confirms delivery (OUT_FOR_DELIVERY -> COMPLETED)
 */
import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import type { Db } from "@/db/client";
import { orders } from "@/db/schema";
import type { OrderDetail } from "@/lib/contracts";
import { ApiError } from "@/server/http";
import { loadOrderDetails, type OrderViewer } from "@/server/mappers/order";
import { completeOrderInTx } from "./pickup";

const DISPATCHABLE = ["PAID", "READY_FOR_PICKUP"] as const;

const DEFAULT_COURIERS = [
  { name: "Rizky Pratama", phone: "0812-3456-7890", vehicle: "Honda Beat • F 4821 ABC" },
  { name: "Dimas Saputra", phone: "0813-9876-5432", vehicle: "Yamaha NMAX • F 6190 KLM" },
  { name: "Fajar Nugroho", phone: "0856-7788-9900", vehicle: "Honda Vario • F 3314 XYZ" },
] as const;

function pickCourier(orderId: string, overrides?: { courierName?: string; courierPhone?: string; courierVehicle?: string }) {
  const idx = orderId.charCodeAt(0) % DEFAULT_COURIERS.length;
  const fallback = DEFAULT_COURIERS[idx] ?? DEFAULT_COURIERS[0];
  return {
    name: overrides?.courierName?.trim() || fallback.name,
    phone: overrides?.courierPhone?.trim() || fallback.phone,
    vehicle: overrides?.courierVehicle?.trim() || fallback.vehicle,
  };
}

export async function dispatchDelivery(
  db: Db,
  args: {
    merchantId: string;
    orderId: string;
    courierName?: string;
    courierPhone?: string;
    courierVehicle?: string;
    now?: Date;
  },
): Promise<OrderDetail> {
  const now = args.now ?? new Date();
  await db.transaction(async (tx) => {
    const [o] = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.id, args.orderId), eq(orders.merchantId, args.merchantId)))
      .for("update");
    if (!o) throw new ApiError("NOT_FOUND", "Pesanan tidak ditemukan");
    if (o.fulfillmentMethod !== "DELIVERY") {
      throw new ApiError("ORDER_STATE_CONFLICT", "Pesanan ini adalah ambil di tempat, bukan pengantaran");
    }
    if (!DISPATCHABLE.includes(o.status as (typeof DISPATCHABLE)[number])) {
      throw new ApiError("ORDER_STATE_CONFLICT", "Pesanan belum siap dikirim atau sudah diantar");
    }
    const courier = pickCourier(o.id, args);
    const [updated] = await tx
      .update(orders)
      .set({
        status: "OUT_FOR_DELIVERY",
        courierName: courier.name,
        courierPhone: courier.phone,
        courierVehicle: courier.vehicle,
        dispatchedAt: now,
        updatedAt: now,
      })
      .where(and(eq(orders.id, o.id), inArray(orders.status, [...DISPATCHABLE])))
      .returning({ id: orders.id });
    if (!updated) throw new ApiError("ORDER_STATE_CONFLICT", "Status pesanan sudah berubah");
  });

  const [detail] = await loadOrderDetails(db, [args.orderId], "merchant");
  if (!detail) throw new ApiError("NOT_FOUND", "Pesanan tidak ditemukan");
  return detail;
}

export async function completeDelivery(
  db: Db,
  args: {
    orderId: string;
    userId: string;
    merchantId: string | null;
    now?: Date;
  },
): Promise<OrderDetail> {
  const now = args.now ?? new Date();
  const viewer: OrderViewer = await db.transaction(async (tx) => {
    const [o] = await tx.select().from(orders).where(eq(orders.id, args.orderId)).for("update");
    if (!o) throw new ApiError("NOT_FOUND", "Pesanan tidak ditemukan");

    const isCustomer = o.customerId === args.userId;
    const isMerchant = Boolean(args.merchantId && o.merchantId === args.merchantId);
    if (!isCustomer && !isMerchant) {
      throw new ApiError("NOT_FOUND", "Pesanan tidak ditemukan");
    }
    if (o.fulfillmentMethod !== "DELIVERY") {
      throw new ApiError("ORDER_STATE_CONFLICT", "Pesanan ini adalah ambil di tempat");
    }
    if (o.status !== "OUT_FOR_DELIVERY") {
      throw new ApiError("ORDER_STATE_CONFLICT", "Pesanan belum dalam pengantaran atau sudah selesai");
    }

    await completeOrderInTx(tx, o, {
      allowedStatuses: ["OUT_FOR_DELIVERY"],
      now,
      delivered: true,
      cancelRejectNote: "Pesanan sudah diantar.",
    });
    return isMerchant ? "merchant" : "customer";
  });

  const [detail] = await loadOrderDetails(db, [args.orderId], viewer);
  if (!detail) throw new ApiError("NOT_FOUND", "Pesanan tidak ditemukan");
  return detail;
}
