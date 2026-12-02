/**
 * Database & ML context retrieval for the Larisin Virtual Assistant.
 * Grounds every reply in live PostgreSQL/PostGIS data, LightGBM/heuristic predictions,
 * Dynamic Discount Optimizer quotes, and user-specific orders/impact.
 */
import "server-only";
import { and, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { menus } from "@/db/schema";
import { CAMPUSES, DEFAULT_SEARCH_RADIUS_M } from "@/lib/constants";
import type {
  AnalyticsResponse,
  BatchCard,
  GlobalStats,
  ImpactSummary,
  InsightsResponse,
  MerchantDashboard,
  MerchantReviewsResponse,
  OrderDetail,
  QuoteAiResponse,
  RepeatCandidate,
  SessionUser,
  WalletResponse,
} from "@/lib/contracts";
import { MINUTE_MS } from "@/lib/time";
import { findNearby } from "@/server/services/discovery/discovery";
import { getMerchantDashboard } from "@/server/services/merchant/dashboard";
import { getAnalytics, getInsights } from "@/server/services/merchant/insights";
import { loadMerchant } from "@/server/services/merchant/profile";
import { repeatCandidates } from "@/server/services/merchant/repeat";
import { listMerchantReviews } from "@/server/services/merchant/reviews";
import { computeQuote } from "@/server/services/merchant/surplus";
import { getWallet } from "@/server/services/merchant/wallet";
import { listCustomerOrders } from "@/server/services/orders/orders";
import { getGlobalStats, getImpactSummary } from "@/server/services/profile/profile";
import type { ParsedAssistantIntent } from "./intent";

export type CustomerAssistantContext = {
  mode: "customer";
  locationLabel: string;
  radiusM: number;
  isLoggedIn: boolean;
  userName: string | null;
  matchedBatches: BatchCard[];
  fallbackBatches: BatchCard[];
  totalLiveMerchants: number;
  activeOrders: OrderDetail[];
  impact: ImpactSummary | null;
  globalStats: Omit<GlobalStats, "is_demo_data">;
};

export type MerchantAssistantContext = {
  mode: "merchant";
  as: "OWNER" | "CASHIER";
  dashboard: MerchantDashboard;
  insights: InsightsResponse | null;
  analytics7d: AnalyticsResponse | null;
  repeatCandidates: RepeatCandidate[];
  wallet: WalletResponse | null;
  reviews: MerchantReviewsResponse | null;
  simulatedQuote: { menuName: string; stock: number; quote: QuoteAiResponse } | null;
};

export type AssistantRetrievedContext = CustomerAssistantContext | MerchantAssistantContext;

const DEFAULT_ORIGIN = CAMPUSES[0];

function flattenBatches(merchants: { batches: BatchCard[] }[]): BatchCard[] {
  return merchants.flatMap((m) => m.batches);
}

function sortBatches(batches: BatchCard[], sort: ParsedAssistantIntent["sort"]): BatchCard[] {
  const copy = [...batches];
  switch (sort) {
    case "price":
      return copy.sort((a, b) => a.selling_price_idr - b.selling_price_idr || (a.distance_m ?? 9e9) - (b.distance_m ?? 9e9));
    case "discount":
      return copy.sort((a, b) => b.discount_pct - a.discount_pct || (a.distance_m ?? 9e9) - (b.distance_m ?? 9e9));
    case "closing_soon":
      return copy.sort((a, b) => a.minutes_to_close - b.minutes_to_close || b.discount_pct - a.discount_pct);
    case "distance":
    case "priority_distance":
    default:
      return copy.sort((a, b) => (a.distance_m ?? 9e9) - (b.distance_m ?? 9e9) || b.discount_pct - a.discount_pct);
  }
}

export async function retrieveCustomerContext(
  db: Db,
  opts: {
    parsed: ParsedAssistantIntent;
    user: SessionUser | null;
    lat?: number;
    lng?: number;
    radiusM?: number;
    locationLabel?: string;
    now: Date;
  },
): Promise<CustomerAssistantContext> {
  const lat = opts.lat ?? opts.user?.default_lat ?? DEFAULT_ORIGIN.lat;
  const lng = opts.lng ?? opts.user?.default_lng ?? DEFAULT_ORIGIN.lng;
  const radiusM = opts.radiusM ?? DEFAULT_SEARCH_RADIUS_M;
  const locationLabel = opts.locationLabel ?? opts.user?.campus_or_area ?? DEFAULT_ORIGIN.name;
  const viewerIsDemo = opts.user?.is_demo === true;

  const [nearby, orders, impact, globalStats] = await Promise.all([
    findNearby(
      db,
      {
        lat,
        lng,
        radius_m: radiusM,
        category: opts.parsed.category ?? undefined,
        max_price: opts.parsed.maxPriceIdr ?? undefined,
        sort: opts.parsed.sort,
        q: opts.parsed.searchQuery ?? undefined,
      },
      opts.now,
      { viewerIsDemo },
    ),
    opts.user
      ? listCustomerOrders(db, opts.user.id, { status: "ACTIVE", limit: 5 }, opts.now)
      : Promise.resolve([]),
    opts.user ? getImpactSummary(db, opts.user.id, opts.now) : Promise.resolve(null),
    getGlobalStats(db, opts.now),
  ]);

  let matched = flattenBatches(nearby.merchants);
  if (opts.parsed.maxDistanceM !== null) {
    matched = matched.filter((b) => b.distance_m !== null && b.distance_m <= opts.parsed.maxDistanceM!);
  }
  matched = sortBatches(matched, opts.parsed.sort);

  let fallbackBatches: BatchCard[] = [];
  if (matched.length === 0) {
    const broad = await findNearby(
      db,
      { lat, lng, radius_m: Math.max(radiusM, 5000), sort: opts.parsed.sort },
      opts.now,
      { viewerIsDemo },
    );
    fallbackBatches = sortBatches(flattenBatches(broad.merchants), opts.parsed.sort).slice(0, 4);
  }

  return {
    mode: "customer",
    locationLabel,
    radiusM,
    isLoggedIn: Boolean(opts.user),
    userName: opts.user?.full_name ?? null,
    matchedBatches: matched.slice(0, 6),
    fallbackBatches,
    totalLiveMerchants: nearby.merchants.length,
    activeOrders: orders,
    impact,
    globalStats,
  };
}

/** Picks an active menu mentioned in the message, or falls back to the top predicted/first active menu. */
async function pickMenuForSimulation(db: Db, merchantId: string, rawMessage: string, topPredictedMenuId?: string) {
  const rows = await db
    .select()
    .from(menus)
    .where(and(eq(menus.merchantId, merchantId), eq(menus.isActive, true)));
  if (!rows.length) return null;
  const lower = rawMessage.toLowerCase();
  const mentioned = rows.find((m) => lower.includes(m.menuName.toLowerCase()));
  if (mentioned) return mentioned;
  if (topPredictedMenuId) {
    const top = rows.find((m) => m.id === topPredictedMenuId);
    if (top) return top;
  }
  return rows[0];
}

export async function retrieveMerchantContext(
  db: Db,
  opts: {
    parsed: ParsedAssistantIntent;
    rawMessage: string;
    merchantId: string;
    as: "OWNER" | "CASHIER";
    now: Date;
  },
): Promise<MerchantAssistantContext> {
  const isOwner = opts.as === "OWNER";
  const [dashboard, insights, analytics7d, repeat, wallet, reviews] = await Promise.all([
    getMerchantDashboard(db, opts.merchantId, opts.now),
    isOwner ? getInsights(db, opts.merchantId, opts.now) : Promise.resolve(null),
    isOwner ? getAnalytics(db, opts.merchantId, 7, opts.now) : Promise.resolve(null),
    isOwner ? repeatCandidates(db, opts.merchantId, { now: opts.now }) : Promise.resolve([]),
    isOwner && (opts.parsed.intent === "WALLET_REVIEWS" || opts.parsed.intent === "GENERAL_HELP")
      ? getWallet(db, opts.merchantId, opts.now)
      : Promise.resolve(null),
    isOwner && opts.parsed.intent === "WALLET_REVIEWS"
      ? listMerchantReviews(db, opts.merchantId, { filter: "all", limit: 5 })
      : Promise.resolve(null),
  ]);

  let simulatedQuote: MerchantAssistantContext["simulatedQuote"] = null;
  if (isOwner && opts.parsed.intent === "PRICE_SIMULATION") {
    const topPredictedId = dashboard.ai_prediction?.per_menu[0]?.menu_id;
    const menu = await pickMenuForSimulation(db, opts.merchantId, opts.rawMessage, topPredictedId);
    if (menu) {
      const merchant = await loadMerchant(db, opts.merchantId);
      const predictedPortions = dashboard.ai_prediction?.per_menu.find((p) => p.menu_id === menu.id)?.predicted_surplus_portions;
      const stock = opts.parsed.simulatedStock ?? Math.max(1, Math.round(predictedPortions ?? 6));
      const minutes = opts.parsed.simulatedClosingMinutes ?? 120;
      const pickupEnd = new Date(opts.now.getTime() + minutes * MINUTE_MS);
      const quote = await computeQuote(db, {
        merchant,
        menu,
        availableStock: stock,
        pickupEndTime: pickupEnd,
        startAt: opts.now,
        now: opts.now,
      });
      simulatedQuote = { menuName: menu.menuName, stock, quote };
    }
  }

  return {
    mode: "merchant",
    as: opts.as,
    dashboard,
    insights,
    analytics7d,
    repeatCandidates: repeat,
    wallet,
    reviews,
    simulatedQuote,
  };
}
