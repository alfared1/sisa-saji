import { connection } from "next/server";
import { getDb } from "@/db";
import { AssistantRequestBody, type AssistantResponse } from "@/lib/contracts";
import { getSessionUser, requirePickupAccess } from "@/server/auth/session";
import { handle, ok, parseJson } from "@/server/http";
import { runAssistantChat } from "@/server/services/assistant";

/**
 * POST /api/v1/assistant/chat -> AssistantResponse.
 * Customer mode works for guests (using location context) and logged-in buyers (adds orders & impact).
 * Merchant mode requires warung owner or cashier access.
 */
export const POST = handle(async (req) => {
  await connection();
  const body = await parseJson(req, AssistantRequestBody);

  if (body.mode === "merchant") {
    const { user, merchantId, as } = await requirePickupAccess();
    const data: AssistantResponse = await runAssistantChat(getDb(), {
      message: body.message,
      mode: "merchant",
      history: body.history,
      user,
      merchantAccess: { merchantId, as },
      context: body.context,
    });
    return ok(data);
  }

  const user = await getSessionUser();
  const data: AssistantResponse = await runAssistantChat(getDb(), {
    message: body.message,
    mode: "customer",
    history: body.history,
    user,
    context: body.context,
  });
  return ok(data);
});
