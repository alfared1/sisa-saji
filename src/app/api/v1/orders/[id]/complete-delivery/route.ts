import { connection } from "next/server";
import { getDb } from "@/db";
import type { OrderResponse } from "@/lib/contracts";
import { pickupMerchantId, requireUser } from "@/server/auth/session";
import { handle, ok, parseUuid } from "@/server/http";
import { completeDelivery } from "@/server/services/orders/delivery";

type Ctx = { params: Promise<{ id: string }> };

/** POST /api/v1/orders/:id/complete-delivery — customer or merchant confirms delivery (OUT_FOR_DELIVERY → COMPLETED). */
export const POST = handle<Ctx>(async (_req, { params }) => {
  await connection();
  const me = await requireUser();
  const id = parseUuid((await params).id, "Pesanan");
  const order = await completeDelivery(getDb(), {
    orderId: id,
    userId: me.id,
    merchantId: pickupMerchantId(me),
  });
  return ok<OrderResponse>({ order });
});
