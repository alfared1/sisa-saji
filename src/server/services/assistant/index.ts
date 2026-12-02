/**
 * Larisin Virtual Assistant orchestrator:
 *   1. Parse intent & filters from natural Indonesian query
 *   2. Retrieve live PostgreSQL/PostGIS, LightGBM predictions & pricing quote data
 *   3. Synthesize grounded reply via configured LLM (Gemini/OpenAI) or local AI responder
 */
import "server-only";
import type { Db } from "@/db/client";
import type { AssistantHistoryTurn, AssistantMode, AssistantResponse, SessionUser } from "@/lib/contracts";
import { getAssistantLlmConfig } from "@/lib/env";
import { retrieveCustomerContext, retrieveMerchantContext, type AssistantRetrievedContext } from "./context";
import { parseAssistantIntent } from "./intent";
import { generateGroundedLlmReply } from "./llm";
import { buildLocalAssistantResponse } from "./local-responder";

export type RunAssistantInput = {
  message: string;
  mode: AssistantMode;
  history: AssistantHistoryTurn[];
  user: SessionUser | null;
  merchantAccess?: { merchantId: string; as: "OWNER" | "CASHIER" } | null;
  context?: {
    lat?: number;
    lng?: number;
    radius_m?: number;
    location_label?: string;
    pathname?: string;
  };
  now?: Date;
};

export async function runAssistantChat(db: Db, input: RunAssistantInput): Promise<AssistantResponse> {
  const now = input.now ?? new Date();
  const parsed = parseAssistantIntent(input.message, input.mode);

  let retrieved: AssistantRetrievedContext;
  if (input.mode === "merchant") {
    if (!input.merchantAccess) {
      throw new Error("merchantAccess is required in merchant mode");
    }
    retrieved = await retrieveMerchantContext(db, {
      parsed,
      rawMessage: input.message,
      merchantId: input.merchantAccess.merchantId,
      as: input.merchantAccess.as,
      now,
    });
  } else {
    retrieved = await retrieveCustomerContext(db, {
      parsed,
      user: input.user,
      lat: input.context?.lat,
      lng: input.context?.lng,
      radiusM: input.context?.radius_m,
      locationLabel: input.context?.location_label,
      now,
    });
  }

  const local = buildLocalAssistantResponse(parsed, retrieved);
  const llmConfig = getAssistantLlmConfig();

  if (llmConfig) {
    const llmReply = await generateGroundedLlmReply({
      config: llmConfig,
      context: retrieved,
      history: input.history,
      message: input.message,
    });
    if (llmReply) {
      return {
        reply: llmReply,
        engine: llmConfig.provider,
        model_label: `${llmConfig.provider === "gemini" ? "Gemini" : "OpenAI"} (${llmConfig.model}) + DB Larisin`,
        cards: local.cards,
        suggestions: local.suggestions,
      };
    }
  }

  const modelVersion =
    retrieved.mode === "merchant" && retrieved.dashboard.ai_prediction?.model_version
      ? retrieved.dashboard.ai_prediction.model_version
      : "PostGIS + LightGBM";

  return {
    reply: local.reply,
    engine: "local-rag",
    model_label:
      retrieved.mode === "merchant"
        ? `Asisten Larisin (${modelVersion})`
        : "Asisten Larisin (PostGIS + DB)",
    cards: local.cards,
    suggestions: local.suggestions,
  };
}
