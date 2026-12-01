import { connection } from "next/server";
import { getDb } from "@/db";
import { DispatchDeliveryBody, type OrderResponse } from "@/lib/contracts";
import { requirePickupAccess } from "@/server/auth/session";
import { handle, ok, parseJson, parseUuid } from "@/server/http";
import { dispatchDelivery } from "@/server/services/orders/delivery";

type Ctx = { params: Promise<{ id: string }> };

/** POST /api/v1/orders/:id/dispatch-delivery — merchant assigns courier & marks OUT_FOR_DELIVERY. */
export const POST = handle<Ctx>(async (req, { params }) => {
  await connection();
  const { merchantId } = await requirePickupAccess();
  const id = parseUuid((await params).id, "Pesanan");
  const body = await parseJson(req, DispatchDeliveryBody).catch(() => ({
    courier_name: undefined,
    courier_phone: undefined,
    courier_vehicle: undefined,
  }));
  const order = await dispatchDelivery(getDb(), {
    merchantId,
    orderId: id,
    courierName: body.courier_name,
    courierPhone: body.courier_phone,
    courierVehicle: body.courier_vehicle,
  });
  return ok<OrderResponse>({ order });
});
