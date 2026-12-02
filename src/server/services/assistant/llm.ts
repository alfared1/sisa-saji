/**
 * Optional external LLM synthesis layer (Gemini or OpenAI) grounded strictly in the
 * live PostgreSQL/PostGIS and LightGBM context. Falls back gracefully when unconfigured.
 */
import type { AssistantHistoryTurn } from "@/lib/contracts";
import type { AssistantLlmConfig } from "@/lib/env";
import { formatClockId, formatIdr } from "@/lib/time";
import type { AssistantRetrievedContext } from "./context";

const LLM_TIMEOUT_MS = 12_000;

function serializeContextForLlm(ctx: AssistantRetrievedContext): Record<string, unknown> {
  if (ctx.mode === "customer") {
    return {
      mode: "customer",
      location_label: ctx.locationLabel,
      radius_m: ctx.radiusM,
      is_logged_in: ctx.isLoggedIn,
      user_name: ctx.userName,
      total_live_merchants: ctx.totalLiveMerchants,
      matched_batches: ctx.matchedBatches.map((b) => ({
        menu_name: b.menu_name,
        merchant_name: b.merchant_name,
        selling_price_idr: b.selling_price_idr,
        original_price_idr: b.original_price_idr,
        discount_pct: b.discount_pct,
        available_stock: b.available_stock,
        distance_m: b.distance_m,
        pickup_end_wib: formatClockId(b.pickup_end_time),
        lauk_available: b.lauk_available,
      })),
      fallback_batches: ctx.fallbackBatches.map((b) => ({
        menu_name: b.menu_name,
        merchant_name: b.merchant_name,
        selling_price_idr: b.selling_price_idr,
        discount_pct: b.discount_pct,
        distance_m: b.distance_m,
      })),
      active_orders: ctx.activeOrders.map((o) => ({
        order_number: o.order_number,
        merchant_name: o.merchant.name,
        status: o.status,
        pickup_code: `SJ-${o.pickup_code}`,
        pickup_deadline_wib: formatClockId(o.pickup_deadline_at),
        total_idr: o.total_customer_paid_idr,
        fulfillment_method: o.fulfillment_method,
      })),
      impact: ctx.impact,
      global_stats: ctx.globalStats,
    };
  }

  const d = ctx.dashboard;
  return {
    mode: "merchant",
    role_at_warung: ctx.as,
    merchant_name: d.merchant.merchant_name,
    is_open: d.merchant.is_open,
    today: d.today,
    active_batches: d.active_batches.map((b) => ({
      menu_name: b.menu_name,
      status: b.status,
      available_stock: b.available_stock,
      selling_price: formatIdr(b.current_selling_price_idr),
      discount_pct: b.current_discount_pct,
    })),
    ai_prediction: d.ai_prediction,
    advisories: ctx.insights?.advisories ?? [],
    analytics_7d: ctx.analytics7d
      ? {
          revenue_recovered_idr: ctx.analytics7d.revenue_recovered_idr,
          portions_sold: ctx.analytics7d.portions_sold,
          portions_wasted: ctx.analytics7d.portions_wasted,
          sell_through_rate: ctx.analytics7d.sell_through_rate,
        }
      : null,
    repeat_yesterday_count: ctx.repeatCandidates.length,
    wallet_balance_idr: ctx.wallet?.balance_idr ?? null,
    reviews_summary: ctx.reviews?.summary ?? null,
    simulated_quote: ctx.simulatedQuote
      ? {
          menu_name: ctx.simulatedQuote.menuName,
          stock: ctx.simulatedQuote.stock,
          recommended_selling_price_idr: ctx.simulatedQuote.quote.recommended_selling_price_idr,
          recommended_discount_pct: ctx.simulatedQuote.quote.recommended_discount_pct,
          sellout_probability: ctx.simulatedQuote.quote.sellout_probability,
          active_users_in_radius: ctx.simulatedQuote.quote.active_users_in_radius,
          explanation: ctx.simulatedQuote.quote.explanation,
        }
      : null,
  };
}

function buildSystemInstruction(ctx: AssistantRetrievedContext): string {
  const dataJson = JSON.stringify(serializeContextForLlm(ctx));
  return [
    "Kamu adalah Asisten Larisin, asisten virtual berbahasa Indonesia yang ramah, ringkas, dan akurat untuk aplikasi Larisin (penyelamatan porsi surplus warung lokal).",
    "Aturan ketat:",
    "1. Jawab HANYA berdasarkan fakta di DATA_SISTEM di bawah. Jangan mengarang nama warung, menu, harga, kode ambil, prediksi, atau angka yang tidak ada di DATA_SISTEM.",
    "2. Gunakan bahasa Indonesia yang santai tapi jelas. Jangan memakai tanda hubung panjang (em dash); gunakan titik, koma, atau titik dua.",
    "3. Format rupiah seperti 'Rp 12.000'. Jika merekomendasikan menu atau menjelaskan prediksi, sebutkan 2-3 poin paling relevan secara ringkas (maksimal 5 kalimat).",
    "4. Jangan menyebut istilah teknis internal seperti nama tabel SQL. Untuk prediksi surplus, kamu boleh menjelaskan bahwa angka dihitung dari model prediksi (LightGBM / histori 4 minggu).",
    `DATA_SISTEM: ${dataJson}`,
  ].join("\n");
}

async function callGemini(
  cfg: Extract<AssistantLlmConfig, { provider: "gemini" }>,
  systemPrompt: string,
  history: AssistantHistoryTurn[],
  message: string,
): Promise<string | null> {
  const contents = [
    ...history.map((h) => ({
      role: h.role === "assistant" ? "model" : "user",
      parts: [{ text: h.content }],
    })),
    { role: "user", parts: [{ text: message }] },
  ];
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    signal: AbortSignal.timeout(LLM_TIMEOUT_MS),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents,
      generationConfig: { temperature: 0.3, maxOutputTokens: 450 },
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    console.warn(`[assistant] gemini (${cfg.model}) HTTP ${res.status}: ${errText.slice(0, 200)}`);
    return null;
  }
  const json = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("").trim();
  return text ? text.replace(/\u2014/g, ", ") : null;
}

async function callOpenAi(
  cfg: Extract<AssistantLlmConfig, { provider: "openai" }>,
  systemPrompt: string,
  history: AssistantHistoryTurn[],
  message: string,
): Promise<string | null> {
  const messages = [
    { role: "system", content: systemPrompt },
    ...history.map((h) => ({ role: h.role, content: h.content })),
    { role: "user", content: message },
  ];
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${cfg.apiKey}`,
    },
    signal: AbortSignal.timeout(LLM_TIMEOUT_MS),
    body: JSON.stringify({
      model: cfg.model,
      messages,
      temperature: 0.3,
      max_tokens: 450,
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    console.warn(`[assistant] openai HTTP ${res.status}: ${errText.slice(0, 200)}`);
    return null;
  }
  const json = (await res.json()) as {
    choices?: { message?: { content?: string | null } }[];
  };
  const text = json.choices?.[0]?.message?.content?.trim();
  return text ? text.replace(/\u2014/g, ", ") : null;
}

export async function generateGroundedLlmReply(args: {
  config: AssistantLlmConfig;
  context: AssistantRetrievedContext;
  history: AssistantHistoryTurn[];
  message: string;
}): Promise<string | null> {
  const systemPrompt = buildSystemInstruction(args.context);
  try {
    if (args.config.provider === "gemini") {
      return await callGemini(args.config, systemPrompt, args.history, args.message);
    }
    return await callOpenAi(args.config, systemPrompt, args.history, args.message);
  } catch (err) {
    console.warn("[assistant] external LLM failed, falling back to local responder", err instanceof Error ? err.message : err);
    return null;
  }
}
