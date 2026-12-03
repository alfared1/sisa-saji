/**
 * Larisin REST API v1 contract — shared by route handlers (validation) and the
 * frontend (types). Client-safe: imports only zod.
 *
 * Conventions
 *  - JSON keys are snake_case. Money is integer IDR. Weights are integer grams.
 *  - Timestamps are ISO-8601 strings (UTC, with `Z`). Local times of day are "HH:MM".
 *  - Every response is an envelope: { success: true, data, meta? } or
 *    { success: false, error: { code, message, details? } }.
 *  - Auth = httpOnly cookie `ss_session` (JWT). Public endpoints are marked.
 */
import { z } from "zod";

/* ================================================================== */
/* Envelope & errors                                                   */
/* ================================================================== */

export const ERROR_CODES = [
  "VALIDATION_ERROR",
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "NOT_FOUND",
  "CONFLICT",
  "RATE_LIMITED",
  "OTP_INVALID",
  "OTP_EXPIRED",
  /** The OTP could not be sent (provider down, or no provider for this channel). Nothing to type. */
  "OTP_DELIVERY_FAILED",
  "MERCHANT_REQUIRED",
  "OUT_OF_STOCK",
  "BATCH_CLOSED",
  "DIFFERENT_MERCHANT",
  "PAYMENT_EXPIRED",
  "INVALID_SIGNATURE",
  "ORDER_STATE_CONFLICT",
  "INVALID_PICKUP_CODE",
  "PICKUP_WINDOW_CLOSED",
  "VOUCHER_INVALID",
  "DB_UNAVAILABLE",
  "INTERNAL_ERROR",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export type ApiSuccess<T> = { success: true; data: T; meta?: Record<string, unknown> };
export type ApiFailure = {
  success: false;
  error: { code: ErrorCode; message: string; details?: unknown };
};
export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

/* ================================================================== */
/* Shared primitives                                                   */
/* ================================================================== */

export const MENU_CATEGORIES = [
  "MAKANAN_BERAT",
  "MAKANAN_RINGAN",
  "MAKANAN_VEGAN",
  "MINUMAN",
  "ROTI_PASTRY",
  "BAHAN_MAKANAN",
  "MYSTERY_BAG",
] as const;
export type MenuCategory = (typeof MENU_CATEGORIES)[number];

export const MENU_CATEGORY_LABELS: Record<MenuCategory, string> = {
  MAKANAN_BERAT: "Makanan Berat",
  MAKANAN_RINGAN: "Makanan Ringan",
  MAKANAN_VEGAN: "Vegan",
  MINUMAN: "Minuman",
  ROTI_PASTRY: "Roti & Pastry",
  BAHAN_MAKANAN: "Bahan Makanan",
  MYSTERY_BAG: "Paket Kejutan",
};

/**
 * Categories buyers filter by and warung create menus in. MYSTERY_BAG stays in the enum for
 * old rows only: closed surprise items are no longer created or shown.
 */
export const BUYER_MENU_CATEGORIES = MENU_CATEGORIES.filter(
  (c): c is Exclude<MenuCategory, "MYSTERY_BAG"> => c !== "MYSTERY_BAG",
);
export const MERCHANT_MENU_CATEGORIES = BUYER_MENU_CATEGORIES;

export const ORDER_STATUSES = [
  "PENDING_PAYMENT",
  "PAID",
  "READY_FOR_PICKUP",
  "OUT_FOR_DELIVERY",
  "COMPLETED",
  "CANCELLED",
  "EXPIRED",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING_PAYMENT: "Belum Dibayar",
  PAID: "Dibayar",
  READY_FOR_PICKUP: "Siap Diambil",
  OUT_FOR_DELIVERY: "Sedang Diantar",
  COMPLETED: "Selesai",
  CANCELLED: "Dibatalkan",
  EXPIRED: "Kedaluwarsa",
};

export const FULFILLMENT_METHODS = ["PICKUP", "DELIVERY"] as const;
export type FulfillmentMethod = (typeof FULFILLMENT_METHODS)[number];

export const BATCH_STATUSES = ["SCHEDULED", "ACTIVE", "SOLD_OUT", "EXPIRED", "CANCELLED"] as const;
export type BatchStatus = (typeof BATCH_STATUSES)[number];

/**
 * BAYAR_DI_WARUNG: the buyer pays the warung at pickup (cash, or the warung's own QRIS). Any
 * warung offers it; pilot warung are forced to it by the server. OVO stays for old orders.
 */
export const PAYMENT_METHODS = ["QRIS", "GOPAY", "OVO", "DANA", "SURPLUS_PAY", "BAYAR_DI_WARUNG"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
/** What the checkout payment picker offers, in this order. */
export const CHECKOUT_PAYMENT_CHOICES = ["QRIS", "BAYAR_DI_WARUNG", "GOPAY", "DANA"] as const satisfies readonly PaymentMethod[];
export type CheckoutPaymentChoice = (typeof CHECKOUT_PAYMENT_CHOICES)[number];

export type UserRole = "CUSTOMER" | "MERCHANT" | "ADMIN";
export type MerchantTier = "REGULAR" | "PREMIUM";

const lat = z.coerce.number().min(-90).max(90);
const lng = z.coerce.number().min(-180).max(180);
const uuid = z.string().uuid();
const isoDateTime = z.string().datetime({ offset: true });
const timeOfDay = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Format jam HH:MM");

/** One "isi porsi" or lauk entry: trimmed, inner spaces collapsed, at most 40 characters. */
export const menuItem = z
  .string()
  .trim()
  .min(1, "Tidak boleh kosong")
  .max(40, "Maksimal 40 karakter")
  .transform((s) => s.replace(/\s+/g, " "));

/** True when a list repeats an entry, ignoring case. */
function hasDuplicateItem(list: readonly string[] | undefined): boolean {
  if (!list) return false;
  const seen = new Set<string>();
  for (const item of list) {
    const key = item.toLocaleLowerCase("id-ID");
    if (seen.has(key)) return true;
    seen.add(key);
  }
  return false;
}
const MYSTERY_REMOVED_MESSAGE = "Paket kejutan tidak tersedia lagi. Tulis isi porsinya.";

/** Accepts 08xx, 628xx, +628xx; the server normalises to +628xx. */
export const phoneNumberSchema = z
  .string()
  .trim()
  .regex(/^(\+62|62|0)8\d{7,12}$/, "Nomor HP tidak valid (contoh: 081234567890)");

/* ================================================================== */
/* Auth & profile                                                      */
/* ================================================================== */

const identifierFields = {
  phone_number: phoneNumberSchema.optional(),
  email: z.string().trim().toLowerCase().email().optional(),
};
const oneIdentifier = (v: { phone_number?: string; email?: string }) =>
  Boolean(v.phone_number) !== Boolean(v.email);

/** POST /api/v1/auth/otp/request — public. */
export const OtpRequestBody = z
  .object({ ...identifierFields, role: z.enum(["CUSTOMER", "MERCHANT"]).default("CUSTOMER") })
  .refine(oneIdentifier, { message: "Isi salah satu: nomor HP atau email" });
export type OtpRequestBody = z.input<typeof OtpRequestBody>;
export type OtpRequestResponse = {
  sent: true;
  channel: "WHATSAPP" | "EMAIL";
  expires_in_seconds: number;
  /** Only when OTP_DEV_MODE is on (no real WhatsApp/email provider configured). */
  dev_code?: string;
};
/**
 * `error.details.reason` of the 403 from /auth/otp/request and /auth/otp/verify while
 * OTP_DEV_MODE is on, for accounts of real people (field pilot warung and their buyers):
 * the code would be shown on screen, so these accounts need real WhatsApp/email delivery.
 */
export const REAL_OTP_REQUIRED_REASON = "REAL_OTP_REQUIRED";
/**
 * `error.details.reason` of the 403 from /auth/otp/request when codes are really sent and
 * the number or email is a shared demo account: those open with the one-tap demo login
 * (/auth/demo), never with a code sent to whoever owns that number.
 */
export const DEMO_LOGIN_ONLY_REASON = "DEMO_LOGIN_ONLY";
/**
 * `error.details.reason` of the 503 OTP_DELIVERY_FAILED from /auth/otp/request:
 *  - PROVIDER_CONFIG: the channel's provider is missing or misconfigured (rejected key or
 *    password, unverified sender domain, disconnected WhatsApp device). Not the user's input.
 *  - QUOTA: the provider's daily sending limit is used up (Gmail: about 500 a day); the
 *    channel stays down until it resets, so the other channel is suggested too.
 *  - TEMPORARY: timeout, network error or provider outage; trying again later may work.
 *  - RECIPIENT: the provider refused this number/email address.
 */
export const OTP_DELIVERY_FAILURE_REASONS = ["PROVIDER_CONFIG", "QUOTA", "TEMPORARY", "RECIPIENT"] as const;
export type OtpDeliveryFailureReason = (typeof OTP_DELIVERY_FAILURE_REASONS)[number];
/** `error.details` of the 503 OTP_DELIVERY_FAILED from /auth/otp/request. */
export type OtpDeliveryFailedDetails = {
  channel: "WHATSAPP" | "EMAIL";
  reason: OtpDeliveryFailureReason;
  /** Set when the other channel can deliver codes right now (the message suggests it). */
  alternative_channel?: "WHATSAPP" | "EMAIL";
};

/** POST /api/v1/auth/otp/verify — public. Sets the session cookie. */
export const OtpVerifyBody = z
  .object({
    ...identifierFields,
    code: z.string().regex(/^\d{6}$/, "Kode OTP 6 digit"),
    role: z.enum(["CUSTOMER", "MERCHANT"]).default("CUSTOMER"),
    /** Required when the account does not exist yet. */
    full_name: z.string().trim().min(2).max(120).optional(),
  })
  .refine(oneIdentifier, { message: "Isi salah satu: nomor HP atau email" });
export type OtpVerifyBody = z.input<typeof OtpVerifyBody>;

/**
 * POST /api/v1/auth/logout — optional body. `push_endpoint` = this device's
 * PushSubscription.endpoint, so it stops receiving the account's notifications.
 */
export const LogoutBody = z.object({ push_endpoint: z.string().url().max(2048).optional() });
export type LogoutBody = z.input<typeof LogoutBody>;

export type SessionUser = {
  id: string;
  role: UserRole;
  full_name: string;
  email: string | null;
  phone_number: string | null;
  campus_or_area: string | null;
  default_lat: number | null;
  default_lng: number | null;
  badge_tier: string;
  loyalty_points: number;
  merchant_id: string | null;
  merchant_slug: string | null;
  /**
   * Cashier ("kasir") of a warung, added by its owner: may see its pickup queue, scan tickets and
   * chat with buyers, nothing else. merchant_id stays null for a cashier (it means owner).
   */
  cashier_of: { merchant_id: string; merchant_name: string; merchant_slug: string } | null;
  /**
   * One of the shared demo accounts anyone can open with one tap. Changes to its identity,
   * warung profile, payout details, menus, opening state and pilot status are refused
   * (403 FORBIDDEN, details.reason = "DEMO_LOCKED"), so the demo stays tidy for everybody.
   */
  is_demo: boolean;
};
export type OtpVerifyResponse = { user: SessionUser; is_new_user: boolean };

/** POST /api/v1/auth/demo: sign in to a seeded demo account (demo deployments only). → OtpVerifyResponse */
export const DemoLoginBody = z.object({ role: z.enum(["CUSTOMER", "MERCHANT"]) });
export type DemoLoginBody = z.input<typeof DemoLoginBody>;
/** GET /api/v1/auth/me — public (user is null when logged out). */
export type AuthMeResponse = { user: SessionUser | null };
/** POST /api/v1/auth/logout → { ok: true } */

/** PATCH /api/v1/profile (403 DEMO_LOCKED for the shared demo accounts). */
export const ProfileUpdateBody = z.object({
  full_name: z.string().trim().min(2).max(120).optional(),
  campus_or_area: z.string().trim().max(100).nullable().optional(),
  default_lat: lat.nullable().optional(),
  default_lng: lng.nullable().optional(),
});
export type ProfileUpdateBody = z.input<typeof ProfileUpdateBody>;

export const WebPushSubscriptionSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({ p256dh: z.string().min(1), auth: z.string().min(1) }),
});
export type WebPushSubscriptionInput = z.infer<typeof WebPushSubscriptionSchema>;

/** PUT /api/v1/profile/location-push — public (client_id identifies the device). */
export const LocationPushBody = z.object({
  client_id: z.string().min(8).max(64),
  lat,
  lng,
  webpush_subscription: WebPushSubscriptionSchema.optional(),
});
export type LocationPushBody = z.input<typeof LocationPushBody>;
export type LocationPushResponse = { ok: true; active_users_in_radius: number };

/** GET /api/v1/push/public-key — public. */
export type PushPublicKeyResponse = { public_key: string | null };

/**
 * PUT /api/v1/push/hunger-alert — public (the push subscription identifies the device).
 * "Notifikasi Jam Lapar": once per WIB night, a push when a warung near this point opens its
 * night discount. Enabling needs lat and lng; the server rounds them (about 110 m) and
 * disabling clears them. → HungerAlertResponse
 */
export const HungerAlertBody = z
  .object({
    client_id: z.string().min(8).max(64),
    webpush_subscription: WebPushSubscriptionSchema,
    enabled: z.boolean(),
    lat: lat.optional(),
    lng: lng.optional(),
    /** Where the point is, in the buyer's words ("Kos Melati", "IPB Dramaga, Bogor"). */
    label: z.string().trim().max(80).optional(),
  })
  .refine((b) => !b.enabled || (b.lat !== undefined && b.lng !== undefined), {
    message: "Lokasi dibutuhkan untuk menyalakan notifikasi",
    path: ["lat"],
  });
export type HungerAlertBody = z.input<typeof HungerAlertBody>;
/** POST /api/v1/push/hunger-alert/status and /hunger-alert/test — public, by this device's endpoint. */
export const HungerAlertEndpointBody = z.object({ endpoint: z.string().url().max(2048) });
export type HungerAlertEndpointBody = z.input<typeof HungerAlertEndpointBody>;
export type HungerAlertResponse = { enabled: boolean; label: string | null; radius_m: number };

export type MonthlyImpact = {
  month: string; // "2026-11"
  orders: number;
  food_saved_grams: number;
  co2_avoided_grams: number;
  money_saved_idr: number;
};
/** GET /api/v1/profile/impact */
export type ImpactSummary = {
  total_food_saved_grams: number;
  total_co2_avoided_grams: number;
  total_money_saved_idr: number;
  tree_equivalent: number;
  completed_orders: number;
  loyalty_points: number;
  badge_tier: string;
  next_badge: { tier: string; min_food_saved_grams: number; progress_pct: number } | null;
  monthly: MonthlyImpact[];
};

/** Upper bound for any per-night portion count a warung types in. */
export const MAX_NIGHTLY_PORTIONS = 500;
const nightlyPortions = z.coerce.number().int().min(0).max(MAX_NIGHTLY_PORTIONS);

/**
 * GET /api/v1/merchant/pilot: whether this warung can join the field pilot right now.
 * Joining is refused (403) while any of these is false; the settings card explains why.
 */
export type PilotAvailability = {
  /** PILOT_INVITE_CODE is set on the server. */
  invite_open: boolean;
  /**
   * Login codes really reach the account owner by WhatsApp or email (OTP_DEV_MODE off and a
   * provider configured). Without it anyone could log in as a real warung with its phone number.
   */
  real_otp_delivery: boolean;
  /** Shared demo account: pilot status is locked (403 DEMO_LOCKED). */
  demo_locked: boolean;
};

/**
 * POST /api/v1/merchant/pilot: join the field pilot with the team's invite code, stating how
 * many portions were usually THROWN AWAY per night before Larisin (not everything left over:
 * the nightly reports' "discarded" count is compared with it). Self-reported by the warung.
 * 403 while PilotAvailability is not all clear. → MerchantMeResponse
 */
export const PilotJoinBody = z.object({
  code: z.string().trim().min(1).max(64),
  /** Portions usually thrown away per night before joining (column name kept for compatibility). */
  baseline_leftover_portions: nightlyPortions,
});
export type PilotJoinBody = z.input<typeof PilotJoinBody>;

/** PATCH /api/v1/merchant/pilot: set the thrown-away baseline once, for a warung that joined without one. → MerchantMeResponse */
export const PilotBaselineBody = z.object({ baseline_leftover_portions: nightlyPortions });
export type PilotBaselineBody = z.input<typeof PilotBaselineBody>;

/** Where portions still unsold after closing went. */
export const LEFTOVER_DESTINATIONS = ["donated", "animal_feed", "compost", "discarded"] as const;
export type LeftoverDestination = (typeof LEFTOVER_DESTINATIONS)[number];
export type LeftoverCounts = Record<LeftoverDestination, number>;

/** PUT /api/v1/merchant/leftovers: record (or correct) one night's leftovers. → LeftoverReportView */
export const LeftoverReportBody = z.object({
  report_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  donated: nightlyPortions,
  animal_feed: nightlyPortions,
  compost: nightlyPortions,
  discarded: nightlyPortions,
});
export type LeftoverReportBody = z.input<typeof LeftoverReportBody>;

/** GET /api/v1/merchant/leftovers?date=YYYY-MM-DD */
export const LeftoverReportQuery = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

export type LeftoverReportView = {
  /** WIB night the report is about. Defaults to last night before 12.00 WIB, tonight after. */
  report_date: string;
  /** Nights that can still be reported or corrected (oldest first). */
  editable_dates: string[];
  /** Portions of that night's surplus batches nobody bought in the app. */
  unsold_in_app: number;
  report: (LeftoverCounts & { updated_at: string }) | null;
  /** Counts toward the public pilot results. */
  is_pilot: boolean;
  /** Portions usually thrown away per night before the pilot (self-reported), or null. */
  baseline_leftover_portions: number | null;
};

/**
 * GET /api/v1/stats/pilot — public. Real results of the field pilot only: completed
 * (picked up and verified by the warung) orders at pilot warung, excluding orders a
 * warung owner placed at their own warung. Demo data is never included.
 */
export type PilotStats = {
  /** Earliest pilot_joined_at; null before the first warung joined. */
  started_at: string | null;
  warung_count: number;
  orders_completed: number;
  portions_rescued: number;
  food_saved_grams: number;
  co2_avoided_grams: number;
  /** What buyers saved versus normal prices. */
  money_saved_idr: number;
  /** Recovery revenue the warung collected for food that would have been thrown away. */
  warung_revenue_idr: number;
  unique_buyers: number;
  /** "Bayar di warung" tickets never collected (expired, or cancelled by the warung as "Tidak datang"). */
  tickets_unclaimed: number;
  /**
   * Nightly leftover reports from pilot warung, on or after the night they joined. Portions
   * that were given away, fed to animals or composted still did not end up as waste.
   * Self-reported by the warung; not checked by the team.
   */
  leftovers: LeftoverCounts & {
    nights_reported: number;
    /**
     * Fewer portions thrown away than before Larisin, in percent: 1 − discarded ÷
     * (baseline × nights reported), over warung that gave a baseline. Both sides count only
     * portions thrown away (the baseline asks how many were usually thrown away per night).
     * Null until one has.
     */
    waste_reduction_pct: number | null;
  };
  warung: {
    name: string;
    slug: string;
    joined_at: string;
    orders_completed: number;
    portions_rescued: number;
    food_saved_grams: number;
    /** Owner's estimate of portions thrown away per night before joining (self-reported). */
    baseline_leftover_portions: number | null;
    nights_reported: number;
    /** Average portions thrown away per reported night. */
    discarded_per_night: number | null;
    waste_reduction_pct: number | null;
  }[];
  /** Completed orders per WIB day, oldest first. */
  daily: { date: string; portions_rescued: number; food_saved_grams: number }[];
};

/** GET /api/v1/stats/global — public. */
export type GlobalStats = {
  total_food_saved_grams: number;
  total_co2_avoided_grams: number;
  total_orders_completed: number;
  active_merchants: number;
  live_batches: number;
  /**
   * True when the totals come from demo data (DEMO_MODE or the payment simulator):
   * the UI must label them as such instead of presenting them as real rescues.
   */
  is_demo_data: boolean;
};

/* ================================================================== */
/* Discovery (customer)                                                */
/* ================================================================== */

export const DISCOVER_SORTS = ["priority_distance", "distance", "discount", "closing_soon", "price"] as const;

/** GET /api/v1/discover/nearby and /discover/map-pins — public. */
export const DiscoverQuery = z.object({
  lat,
  lng,
  radius_m: z.coerce.number().int().min(100).max(10000).default(2000),
  category: z.enum(MENU_CATEGORIES).optional(),
  max_price: z.coerce.number().int().positive().optional(),
  sort: z.enum(DISCOVER_SORTS).default("priority_distance"),
  q: z.string().trim().max(60).optional(),
});
export type DiscoverQuery = z.input<typeof DiscoverQuery>;

/**
 * Hygiene and portion signals from buyer reviews. Each is null until at least
 * TRUST_SIGNAL_MIN_REVIEWS reviews answered that question (the server applies the threshold).
 * `count` counts reviews (ulasan), not distinct buyers.
 */
export type TrustSignals = {
  /** Average of "Seberapa bersih?" answers, 1-5, one decimal. */
  hygiene: { avg: number; count: number } | null;
  /** Share of "Ya, kenyang" answers in percent (0-100, whole number). */
  portion_full: { pct: number; count: number } | null;
};

/**
 * Tonight's photo of the batch, uploaded by the warung. `url` is served by
 * GET /api/v1/batches/:batchId/photo?v=… (checked on every read; 404 once it may no longer
 * be shown). kind "real": a pilot warung's photo, public ("Foto asli etalase"). kind "demo":
 * uploaded by a shared demo account, only visible to demo sessions ("Foto contoh akun demo").
 */
export type BatchPhotoMeta = { url: string; uploaded_at: string; kind: "real" | "demo" };

export type BatchCard = {
  batch_id: string;
  menu_id: string;
  menu_name: string;
  category: MenuCategory;
  description: string | null;
  /** Menu-level photo URL; only sent for pilot warung (null otherwise). */
  image_url: string | null;
  /** What is always in one portion; may be empty for menus created before contents existed. */
  contents: string[];
  /** All lauk the menu offers (the buyer picks one). Empty for fixed menus. */
  lauk_options: string[];
  /** Tonight's lauk still available, a subset of lauk_options. */
  lauk_available: string[];
  /** The warung's promise for tonight; false = smaller portion than usual. */
  full_portion: boolean;
  photo: BatchPhotoMeta | null;
  merchant_trust: TrustSignals;
  portion_weight_grams: number;
  original_price_idr: number;
  selling_price_idr: number;
  discount_pct: number;
  available_stock: number;
  initial_stock: number;
  auto_discount_enabled: boolean;
  pickup_start_time: string;
  pickup_end_time: string;
  minutes_to_close: number;
  merchant_id: string;
  merchant_slug: string;
  merchant_name: string;
  /** Real warung in the field pilot: paid at the warung, no service fee, no vouchers. */
  merchant_is_pilot: boolean;
  distance_m: number | null;
};

export type MerchantSummary = {
  id: string;
  slug: string;
  name: string;
  category: MenuCategory;
  address: string;
  lat: number;
  lng: number;
  distance_m: number | null;
  is_verified: boolean;
  /** Real warung in the field pilot (see BatchCard.merchant_is_pilot). */
  is_pilot: boolean;
  tier: MerchantTier;
  /** Only meaningful when total_reviews > 0 (show "Belum ada ulasan" otherwise). */
  rating_avg: number;
  total_reviews: number;
  trust: TrustSignals;
  logo_url: string | null;
  is_open: boolean;
  max_discount_pct: number;
  min_price_idr: number;
  total_available_stock: number;
  /** Latest pickup_end_time among active batches. */
  closes_at: string | null;
  batches: BatchCard[];
};

export type NearbyResponse = {
  radius_m: number;
  total_batches: number;
  merchants: MerchantSummary[];
};

export type MapPin = {
  merchant_id: string;
  slug: string;
  merchant_name: string;
  lat: number;
  lng: number;
  distance_m: number;
  max_discount_pct: number;
  total_available_stock: number;
  pickup_end_time: string;
  is_verified: boolean;
};
export type MapPinsResponse = { pins: MapPin[] };

/**
 * GET /api/v1/discover/map-pins/all?lat&lng — public. Every warung on the
 * platform (the nationwide "Seluruh Indonesia" map), with or without live
 * surplus. lat/lng are optional (both or neither) and only add `distance_m`.
 */
export const AllMapPinsQuery = z
  .object({ lat: lat.optional(), lng: lng.optional() })
  .refine((q) => (q.lat === undefined) === (q.lng === undefined), {
    message: "lat dan lng harus dikirim bersama",
    path: ["lat"],
  });
export type AllMapPinsQuery = z.input<typeof AllMapPinsQuery>;

/** Upper bound of GET /discover/map-pins/all (live warung come first, so they are never cut). */
export const ALL_MAP_PINS_LIMIT = 2000;

export type WarungMapPin = {
  merchant_id: string;
  slug: string;
  merchant_name: string;
  category: MenuCategory;
  lat: number;
  lng: number;
  /** Nearest campus/city hub (a CampusId from src/lib/constants.ts); null when far from every hub. */
  hub_id: string | null;
  is_verified: boolean;
  is_open: boolean;
  rating_avg: number;
  total_reviews: number;
  /** Has at least one live batch now (warung open, ACTIVE, stock > 0, before pickup_end_time). */
  live: boolean;
  /** Live batches (menus) right now; 0 when idle. */
  live_menu_count: number;
  total_available_stock: number;
  max_discount_pct: number;
  /** Cheapest live recovery price; 0 when idle. */
  min_price_idr: number;
  /** Soonest pickup_end_time among live batches; null when idle. */
  pickup_end_time: string | null;
  /** Meters from lat/lng when given, otherwise null. */
  distance_m: number | null;
};
export type AllMapPinsResponse = { pins: WarungMapPin[]; truncated: boolean };

export type ReviewItem = {
  id: string;
  rating: number;
  tags: string[];
  comment: string | null;
  /** 1-5, null when the reviewer skipped the question. */
  hygiene_rating: number | null;
  /** true = "Ya, kenyang", false = "Lebih sedikit dari biasa", null = skipped. */
  portion_full: boolean | null;
  /** First name + initial, e.g. "Raka P." */
  customer_name: string;
  created_at: string;
  /** The warung's reply under the review. Optional for cached responses from before replies. */
  merchant_reply?: string | null;
};

/** GET /api/v1/merchants/:slugOrId?lat&lng — public. */
export const MerchantDetailQuery = z.object({ lat: lat.optional(), lng: lng.optional() });
export type MerchantDetail = MerchantSummary & {
  description: string | null;
  banner_url: string | null;
  whatsapp_number: string;
  operational_open_time: string; // "HH:MM"
  operational_close_time: string;
  reviews: ReviewItem[];
  /** null when logged out. */
  subscription: { notify_on_surplus_live: boolean; notify_on_ai_prediction: boolean } | null;
};

/** POST /api/v1/merchants/:id/subscribe */
export const SubscribeBody = z.object({
  subscribed: z.boolean(),
  notify_on_surplus_live: z.boolean().default(true),
  notify_on_ai_prediction: z.boolean().default(true),
});
export type SubscribeBody = z.input<typeof SubscribeBody>;
export type SubscribeResponse = { subscribed: boolean };

/** GET /api/v1/subscriptions — the customer's favourite warung. */
export type SubscriptionItem = {
  merchant_id: string;
  merchant_slug: string;
  merchant_name: string;
  notify_on_surplus_live: boolean;
  notify_on_ai_prediction: boolean;
  /** Tonight's prediction for the warung, when available. */
  predicted_surplus_portions: number | null;
  has_live_batches: boolean;
};
export type SubscriptionsResponse = { subscriptions: SubscriptionItem[] };

/**
 * GET /api/v1/stream/batches?lat&lng&radius_m — public Server-Sent Events.
 * Event name "batch" with JSON data BatchStreamEvent; ": ping" comments every 20 s.
 */
export type BatchStreamEvent = {
  batch_id: string;
  merchant_id: string;
  available_stock: number;
  discount_pct: number;
  selling_price_idr: number;
  status: BatchStatus;
  lauk_available: string[];
  updated_at: string;
};

/* ================================================================== */
/* Checkout, payment & orders                                          */
/* ================================================================== */

export type Voucher = {
  code: string;
  title: string;
  discount_idr: number;
  min_subtotal_idr: number;
};
/** GET /api/v1/vouchers — public. */
export type VouchersResponse = { vouchers: Voucher[] };

/** POST /api/v1/orders/checkout — customer. Reserves stock for PAYMENT_TTL_SECONDS. */
export const CheckoutBody = z
  .object({
    merchant_id: uuid,
    items: z
      .array(
        z.object({
          batch_id: uuid,
          quantity: z.number().int().min(1).max(10),
          /**
           * Chosen lauk; must be in the batch's lauk_available at checkout (compared ignoring
           * case). Omitted = the buyer chooses at the counter. One batch may appear on several
           * lines with different lauk.
           */
          lauk: menuItem.optional(),
        }),
      )
      .min(1)
      .max(10),
    fulfillment_method: z.enum(FULFILLMENT_METHODS).default("PICKUP"),
    delivery_address: z.string().trim().max(300).optional(),
    delivery_notes: z.string().trim().max(200).optional(),
    delivery_lat: lat.optional(),
    delivery_lng: lng.optional(),
    scheduled_pickup_time: isoDateTime.optional(),
    uses_own_lunchbox: z.boolean().default(false),
    payment_method: z.enum(PAYMENT_METHODS).default("QRIS"),
    voucher_code: z.string().trim().toUpperCase().max(30).optional(),
  })
  .superRefine((val, ctx) => {
    if (val.fulfillment_method === "DELIVERY") {
      if (!val.delivery_address || val.delivery_address.trim().length < 5) {
        ctx.addIssue({
          code: "custom",
          path: ["delivery_address"],
          message: "Tulis alamat atau patokan pengantaran (minimal 5 karakter)",
        });
      }
    }
  });
export type CheckoutBody = z.input<typeof CheckoutBody>;

/** POST /api/v1/orders/:id/dispatch-delivery — merchant assigns courier & marks OUT_FOR_DELIVERY. */
export const DispatchDeliveryBody = z.object({
  courier_name: z.string().trim().min(2).max(100).optional(),
  courier_phone: z.string().trim().min(6).max(25).optional(),
  courier_vehicle: z.string().trim().min(3).max(60).optional(),
});
export type DispatchDeliveryBody = z.input<typeof DispatchDeliveryBody>;

export type OrderItemView = {
  batch_id: string;
  menu_id: string;
  menu_name: string;
  quantity: number;
  unit_original_price_idr: number;
  unit_selling_price_idr: number;
  discount_pct: number;
  portion_weight_grams: number;
  /** Chosen lauk (stored casing); null when none was chosen. */
  lauk: string | null;
};

export type OrderDetail = {
  id: string;
  order_number: string;
  status: OrderStatus;
  fulfillment_method: FulfillmentMethod;
  merchant: {
    id: string;
    slug: string;
    name: string;
    address: string;
    lat: number;
    lng: number;
    whatsapp_number: string;
    /**
     * Real warung in the field pilot. Always sent; optional only because tickets cached
     * offline before this field existed lack it (show neutral copy then).
     */
    is_pilot?: boolean;
    /**
     * isDemoData() when the order was read: the app runs on demo data. With is_pilot false
     * this warung is fictional. Optional for the same reason as is_pilot.
     */
    is_demo_data?: boolean;
  };
  customer: { id: string; full_name: string; phone_number: string | null };
  items: OrderItemView[];
  subtotal_original_idr: number;
  subtotal_recovery_idr: number;
  voucher_discount_idr: number;
  platform_commission_idr: number;
  delivery_fee_idr: number;
  delivery_address: string | null;
  delivery_notes: string | null;
  delivery_lat: number | null;
  delivery_lng: number | null;
  courier: { name: string; phone: string | null; vehicle: string | null } | null;
  dispatched_at: string | null;
  delivered_at: string | null;
  total_customer_paid_idr: number;
  net_merchant_payout_idr: number;
  money_saved_idr: number;
  uses_own_lunchbox: boolean;
  payment_method: PaymentMethod;
  payment_expires_at: string;
  paid_at: string | null;
  scheduled_pickup_time: string | null;
  pickup_deadline_at: string;
  picked_up_at: string | null;
  /** 4 digits; null until paid. Display as `SJ-XXXX`. */
  pickup_code: string | null;
  /** Value to encode in the pickup QR; null until paid. */
  pickup_qr_token: string | null;
  /** QRIS payload to render as QR; only while PENDING_PAYMENT. */
  qris_string: string | null;
  /** Grams for this order (credited to impact once COMPLETED). */
  food_saved_grams: number;
  co2_avoided_grams: number;
  cancel_reason: string | null;
  /**
   * Buyer's request to cancel this paid online order; the warung approves or rejects it.
   * Optional only because tickets cached offline before this field existed lack it.
   */
  cancel_request?: {
    status: CancelRequestStatus;
    /** The buyer's reason as one sentence ("Salah pesan. …"). */
    reason: string;
    requested_at: string;
    responded_at: string | null;
    /** The warung's note when it rejected the request. */
    response: string | null;
  } | null;
  /** Full refund of a cancelled paid order (simulated). Optional for the same reason. */
  refund?: { amount_idr: number; refunded_at: string; ref: string } | null;
  /** Chat messages from the other side the viewer has not opened yet. */
  unread_messages?: number;
  review: {
    rating: number;
    tags: string[];
    comment: string | null;
    hygiene_rating: number | null;
    portion_full: boolean | null;
  } | null;
  created_at: string;
};
export type CheckoutResponse = { order: OrderDetail };

/** GET /api/v1/orders?status=… — customer's own orders, newest first. */
export const OrderListQuery = z.object({
  status: z.enum([...ORDER_STATUSES, "ACTIVE"]).optional(), // ACTIVE = PENDING_PAYMENT|PAID|READY_FOR_PICKUP
  limit: z.coerce.number().int().min(1).max(100).default(30),
});
export type OrdersResponse = { orders: OrderDetail[] };
/** GET /api/v1/orders/:id → { order: OrderDetail } (customer owner or the order's merchant). */
export type OrderResponse = { order: OrderDetail };

/** POST /api/v1/orders/:id/cancel — customer: PENDING_PAYMENT, or an open "bayar di warung" ticket. → OrderResponse */

/* ------------------------------ Order chat ------------------------------ */

export type MessageSender = "CUSTOMER" | "MERCHANT";
export type OrderMessage = {
  id: string;
  sender: MessageSender;
  body: string;
  created_at: string;
  /** When the other side opened the chat after this message. */
  read_at: string | null;
  /** Written by the viewer. */
  mine: boolean;
};
/**
 * GET /api/v1/orders/:id/messages — the order's buyer or warung (`?as=merchant` when the viewer
 * is both). Oldest first; opening marks the other side's messages read. → OrderMessagesResponse
 */
export const OrderMessagesQuery = z.object({ as: z.enum(["customer", "merchant"]).optional() });
export type OrderMessagesResponse = { messages: OrderMessage[]; can_send: boolean; viewer: MessageSender };
/**
 * POST /api/v1/orders/:id/messages — sends one message while the order waits to be collected
 * (409 otherwise, 429 RATE_LIMITED past the per-order limit). → OrderMessageResponse
 */
export const SendOrderMessageBody = z.object({
  body: z.string().trim().min(1, "Tulis pesannya dulu").max(500),
  as: z.enum(["customer", "merchant"]).optional(),
});
export type SendOrderMessageBody = z.input<typeof SendOrderMessageBody>;
export type OrderMessageResponse = { message: OrderMessage };

export const CANCEL_REQUEST_STATUSES = ["PENDING", "APPROVED", "REJECTED"] as const;
export type CancelRequestStatus = (typeof CANCEL_REQUEST_STATUSES)[number];

/**
 * POST /api/v1/orders/:id/cancel-request — customer: asks the warung to cancel a paid online
 * order (PAID / READY_FOR_PICKUP, before the pickup deadline, once per order). "OTHER" needs a
 * note. → OrderResponse (409 ORDER_STATE_CONFLICT when not possible).
 */
export const CancelRequestBody = z.object({
  reason: z.enum(["CANNOT_COME", "WRONG_ORDER", "CHANGED_MIND", "OTHER"]),
  note: z.string().trim().max(200).optional(),
});
export type CancelRequestBody = z.input<typeof CancelRequestBody>;

/**
 * POST /api/v1/merchant/orders/:id/cancel-request — the warung answers a pending request:
 * APPROVE (cancel + full refund, portions back on the shelf) or REJECT (note required, shown to
 * the buyer). → OrderResponse
 */
export const CancelRequestDecisionBody = z.object({
  decision: z.enum(["APPROVE", "REJECT"]),
  note: z.string().trim().max(200).optional(),
});
export type CancelRequestDecisionBody = z.input<typeof CancelRequestDecisionBody>;

/**
 * POST /api/v1/orders/:id/simulate-payment — customer, demo only
 * (PAYMENT_PROVIDER=simulator). Internally sends a correctly signed webhook. → OrderResponse
 */

/**
 * POST /api/v1/webhooks/payment — payment gateway → server.
 * Header `x-signature`: hex HMAC-SHA512 of the raw body with PAYMENT_WEBHOOK_SECRET.
 */
export const PaymentWebhookBody = z.object({
  order_id: uuid,
  gateway_ref: z.string().min(1).max(120),
  status: z.enum(["PAID", "FAILED", "EXPIRED"]),
  amount_idr: z.number().int().nonnegative(),
});
export type PaymentWebhookBody = z.infer<typeof PaymentWebhookBody>;

/** POST /api/v1/orders/:id/review — customer, only COMPLETED, once. → OrderResponse */
export const ReviewBody = z.object({
  rating: z.number().int().min(1).max(5),
  tags: z.array(z.string().trim().min(1).max(30)).max(6).default([]),
  comment: z.string().trim().max(500).optional(),
  /** "Seberapa bersih tempat dan makanannya?" (optional). */
  hygiene_rating: z.number().int().min(1).max(5).optional(),
  /** "Porsinya sesuai porsi normal?" (optional). */
  portion_full: z.boolean().optional(),
});
export type ReviewBody = z.input<typeof ReviewBody>;

/** POST /api/v1/orders/lookup-pickup — merchant. Finds the merchant's order by code or QR token. */
export const PickupLookupBody = z.object({
  pickup_code_or_qr_token: z.string().trim().min(4).max(200),
});
export type PickupLookupBody = z.input<typeof PickupLookupBody>;
/** → OrderResponse */

/**
 * `error.details` of 400 INVALID_PICKUP_CODE (lookup-pickup and verify-pickup) when a typed
 * 4-digit code was wrong: typed attempts left before code entry is locked (RATE_LIMITED) for
 * `window_minutes`. Absent for QR tokens, which are not limited.
 */
export type InvalidPickupCodeDetails = { attempts_left: number; window_minutes: number };

/** POST /api/v1/orders/:id/verify-pickup — merchant. READY_FOR_PICKUP → COMPLETED. → OrderResponse */
export const VerifyPickupBody = z.object({
  pickup_code_or_qr_token: z.string().trim().min(4).max(200),
  proof_image_url: z.string().url().optional(),
});
export type VerifyPickupBody = z.input<typeof VerifyPickupBody>;

/**
 * POST /api/v1/merchant/orders/:id/cancel — merchant. Cancels an open, unpaid "bayar di
 * warung" ticket: NO_SHOW = "Tidak datang", OUT_OF_STOCK = "Stok habis"; the portions go back
 * to the batch. A paid online order can only be cancelled with OUT_OF_STOCK: full refund, the
 * menu's remaining stock becomes 0. The buyer sees the reason. → OrderResponse
 */
export const MerchantTicketCancelBody = z.object({ reason: z.enum(["NO_SHOW", "OUT_OF_STOCK"]) });
export type MerchantTicketCancelBody = z.input<typeof MerchantTicketCancelBody>;

/**
 * "Titip Antar Kolektif" waiting list. Collective delivery does not exist (self-pickup is the
 * rule); this only records interest. GET /api/v1/delivery-interest is public; POST (upsert,
 * 403 DEMO_LOCKED for demo accounts) and DELETE need a login. All return
 * DeliveryInterestResponse. Kos names are never returned to anyone but their author.
 */
export const DeliveryInterestBody = z.object({ kos_name: z.string().trim().min(2).max(60) });
export type DeliveryInterestBody = z.input<typeof DeliveryInterestBody>;
export type DeliveryInterestResponse = { count: number; mine: { kos_name: string } | null };

/* ================================================================== */
/* Merchant                                                            */
/* ================================================================== */

/** POST /api/v1/merchant/onboarding — logged-in user without a warung (becomes MERCHANT). 403 DEMO_LOCKED for demo accounts. */
export const MerchantOnboardingBody = z.object({
  merchant_name: z.string().trim().min(3).max(150),
  merchant_category: z.enum(MENU_CATEGORIES).default("MAKANAN_BERAT"),
  description: z.string().trim().max(500).optional(),
  address: z.string().trim().min(5).max(300),
  lat,
  lng,
  whatsapp_number: phoneNumberSchema,
  operational_open_time: timeOfDay.default("09:00"),
  operational_close_time: timeOfDay.default("22:00"),
  default_surplus_start_time: timeOfDay.default("20:00"),
  bank_code: z.string().trim().max(30).optional(),
  bank_account_number: z.string().trim().max(50).optional(),
  bank_account_holder: z.string().trim().max(120).optional(),
});
export type MerchantOnboardingBody = z.input<typeof MerchantOnboardingBody>;

/** PATCH /api/v1/merchant/me (403 DEMO_LOCKED for the shared demo warung). */
export const MerchantUpdateBody = MerchantOnboardingBody.partial().extend({
  is_open: z.boolean().optional(),
});
export type MerchantUpdateBody = z.input<typeof MerchantUpdateBody>;

export type MerchantProfile = {
  id: string;
  slug: string;
  merchant_name: string;
  merchant_category: MenuCategory;
  description: string | null;
  address: string;
  lat: number;
  lng: number;
  whatsapp_number: string;
  operational_open_time: string;
  operational_close_time: string;
  default_surplus_start_time: string;
  is_open: boolean;
  merchant_verified: boolean;
  /** Joined the field pilot with the invite code. */
  is_pilot: boolean;
  pilot_joined_at: string | null;
  pilot_baseline_leftover_portions: number | null;
  subscription_tier: MerchantTier;
  subscription_expires_at: string | null;
  wallet_balance_idr: number;
  rating_avg: number;
  total_reviews: number;
  historical_conversion_rate: number;
  logo_url: string | null;
  banner_url: string | null;
  /** Payout details for prefill. The account number is write-only: only a mask ("••••6789") is returned. */
  bank_code: string | null;
  bank_account_holder: string | null;
  bank_account_number_masked: string | null;
};
/** GET /api/v1/merchant/me → MerchantMeResponse (404 MERCHANT_REQUIRED if no warung yet). */
export type MerchantMeResponse = { merchant: MerchantProfile; menus: MenuView[] };

/**
 * POST /api/v1/merchant/menus/:id/photo — owner, raw JPEG (Content-Type: image/jpeg) → MenuResponse
 * (201) with image_url set to the stored photo; DELETE removes it. 403 DEMO_LOCKED on the demo warung.
 */
export type MenuResponse = { menu: MenuView };
export type MenuView = {
  id: string;
  menu_name: string;
  category: MenuCategory;
  description: string | null;
  image_url: string | null;
  original_price_idr: number;
  min_recovery_price_idr: number;
  portion_weight_grams: number;
  /** "Isi porsi"; empty only for menus created before contents existed. */
  contents: string[];
  /** Lauk the buyer picks one of; empty for fixed menus. */
  lauk_options: string[];
  is_active: boolean;
};

const menuContents = z.array(menuItem).max(12, "Paling banyak 12 isi porsi");
const menuLaukOptions = z.array(menuItem).max(8, "Paling banyak 8 pilihan lauk");
const DUPLICATE_ITEM_MESSAGE = "Ada isi yang sama dua kali";

/** POST /api/v1/merchant/menus → { menu: MenuView } (403 DEMO_LOCKED for the shared demo warung) */
export const MenuCreateBody = z
  .object({
    menu_name: z.string().trim().min(2).max(150),
    category: z.enum(MENU_CATEGORIES).default("MAKANAN_BERAT"),
    description: z.string().trim().max(500).optional(),
    image_url: z.string().url().optional(),
    original_price_idr: z.number().int().min(1000).max(1_000_000),
    min_recovery_price_idr: z.number().int().min(500),
    portion_weight_grams: z.number().int().min(10).max(5000).default(200),
    /** Required for new menus: at least one contents item or lauk option in total. */
    contents: menuContents.default([]),
    lauk_options: menuLaukOptions.default([]),
    /** Closed surprise items are no longer accepted; only `false` (or omitted) is valid. */
    is_mystery_bag: z.literal(false, { message: MYSTERY_REMOVED_MESSAGE }).optional(),
  })
  .refine((m) => m.min_recovery_price_idr <= m.original_price_idr, {
    message: "Harga minimum tidak boleh melebihi harga normal",
    path: ["min_recovery_price_idr"],
  })
  .refine((m) => m.category !== "MYSTERY_BAG", { message: MYSTERY_REMOVED_MESSAGE, path: ["category"] })
  .refine((m) => m.contents.length + m.lauk_options.length >= 1, {
    message: "Tulis minimal satu isi porsi",
    path: ["contents"],
  })
  .refine((m) => !hasDuplicateItem(m.contents), { message: DUPLICATE_ITEM_MESSAGE, path: ["contents"] })
  .refine((m) => !hasDuplicateItem(m.lauk_options), { message: DUPLICATE_ITEM_MESSAGE, path: ["lauk_options"] });
export type MenuCreateBody = z.input<typeof MenuCreateBody>;
/**
 * PATCH /api/v1/merchant/menus/:id → { menu: MenuView } (403 DEMO_LOCKED for the shared demo
 * warung). The service checks the merged menu still lists at least one contents item or lauk.
 */
export const MenuUpdateBody = z
  .object({
    menu_name: z.string().trim().min(2).max(150).optional(),
    category: z.enum(MENU_CATEGORIES).optional(),
    description: z.string().trim().max(500).nullable().optional(),
    image_url: z.string().url().nullable().optional(),
    original_price_idr: z.number().int().min(1000).max(1_000_000).optional(),
    min_recovery_price_idr: z.number().int().min(500).optional(),
    portion_weight_grams: z.number().int().min(10).max(5000).optional(),
    contents: menuContents.optional(),
    lauk_options: menuLaukOptions.optional(),
    is_mystery_bag: z.literal(false, { message: MYSTERY_REMOVED_MESSAGE }).optional(),
    is_active: z.boolean().optional(),
  })
  .refine((m) => m.category !== "MYSTERY_BAG", { message: MYSTERY_REMOVED_MESSAGE, path: ["category"] })
  .refine((m) => !hasDuplicateItem(m.contents), { message: DUPLICATE_ITEM_MESSAGE, path: ["contents"] })
  .refine((m) => !hasDuplicateItem(m.lauk_options), { message: DUPLICATE_ITEM_MESSAGE, path: ["lauk_options"] });
export type MenuUpdateBody = z.input<typeof MenuUpdateBody>;

/** POST /api/v1/merchant/surplus/quote-ai — synchronous AI quote before publishing. */
export const QuoteAiBody = z.object({
  menu_id: uuid,
  available_stock: z.number().int().min(1).max(500),
  pickup_end_time: isoDateTime,
});
export type QuoteAiBody = z.input<typeof QuoteAiBody>;
export type EscalationStep = {
  time: string;
  minutes_to_close: number;
  discount_pct: number;
  selling_price_idr: number;
  expected_remaining_stock: number;
};
export type QuoteAiResponse = {
  menu_id: string;
  original_price_idr: number;
  min_recovery_price_idr: number;
  sellout_probability: number; // 0..1
  predicted_surplus_portions: number | null;
  recommended_discount_pct: number;
  recommended_selling_price_idr: number;
  floor_applied: boolean;
  minutes_to_close: number;
  active_users_in_radius: number;
  escalation_schedule: EscalationStep[];
  model_version: string;
  /** Short Indonesian sentences explaining the recommendation. */
  explanation: string[];
};

/** POST /api/v1/merchant/surplus/publish → PublishResponse */
export const PublishBody = z.object({
  menu_id: uuid,
  initial_stock: z.number().int().min(1).max(500),
  pickup_start_time: isoDateTime.optional(), // default: now
  pickup_end_time: isoDateTime,
  auto_discount_enabled: z.boolean().default(true),
  /** Manual price override; when omitted the optimizer's recommendation is used. */
  discount_pct_override: z.number().int().min(0).max(90).optional(),
  /**
   * Tonight's lauk still available, a subset of the menu's lauk_options (at least one when
   * the menu has options). Omitted = all of them.
   */
  lauk_available: z.array(menuItem).max(8).optional(),
  /** false = tonight's portion is smaller than usual (buyers see "Porsi lebih kecil"). */
  full_portion: z.boolean().default(true),
});
export type PublishBody = z.input<typeof PublishBody>;

/**
 * Who can see a batch photo: PUBLIC (pilot warung, everyone), DEMO (uploaded by a demo
 * account: demo sessions and the owner, for DEMO_BATCH_PHOTO_TTL_MINUTES), OWNER (any other
 * warung: only the owner, as a preview).
 */
export type BatchPhotoVisibility = "PUBLIC" | "DEMO" | "OWNER";
export type MerchantBatchPhoto = {
  url: string;
  uploaded_at: string;
  visibility: BatchPhotoVisibility;
  demo_only: boolean;
  /** When a DEMO photo stops being shown; null otherwise (it goes when the batch ends). */
  expires_at: string | null;
};

export type MerchantBatchView = {
  id: string;
  menu_id: string;
  menu_name: string;
  contents: string[];
  lauk_options: string[];
  lauk_available: string[];
  full_portion: boolean;
  photo: MerchantBatchPhoto | null;
  /** Photo uploads left for this batch (BATCH_PHOTO_MAX_UPLOADS minus every upload so far). */
  photo_uploads_left: number;
  initial_stock: number;
  available_stock: number;
  reserved_stock: number;
  sold: number;
  original_price_idr: number;
  /** Floor price: a manual discount never goes below it. */
  min_recovery_price_idr: number;
  current_discount_pct: number;
  current_selling_price_idr: number;
  auto_discount_enabled: boolean;
  predicted_sellout_prob: number | null;
  pickup_start_time: string;
  pickup_end_time: string;
  status: BatchStatus;
  last_price_updated_at: string;
  /** Next automatic price step, when auto discount is on. */
  next_escalation: { at: string; discount_pct: number; selling_price_idr: number } | null;
};
export type PublishResponse = { batch: MerchantBatchView; notified_devices: number };

/** PATCH /api/v1/merchant/surplus/:batchId/stock — exactly one of delta / available_stock. */
export const StockPatchBody = z
  .object({
    delta: z.number().int().min(-500).max(500).optional(),
    available_stock: z.number().int().min(0).max(500).optional(),
  })
  .refine((b) => (b.delta === undefined) !== (b.available_stock === undefined), {
    message: "Isi salah satu: delta atau available_stock",
  });
export type StockPatchBody = z.input<typeof StockPatchBody>;
/**
 * PATCH /api/v1/merchant/surplus/:batchId — cancel a batch, toggle auto discount, set the
 * discount by hand, or update tonight's lauk (subset of the menu's options, at least one when it has options) and the
 * portion promise while the batch is live. At least one field.
 */
export const BatchPatchBody = z
  .object({
    status: z.literal("CANCELLED").optional(),
    auto_discount_enabled: z.boolean().optional(),
    lauk_available: z.array(menuItem).max(8).optional(),
    full_portion: z.boolean().optional(),
    /**
     * Manual discount while the batch is live: the price is recomputed (rounded up to Rp 500,
     * never below the menu's floor), logged as MANUAL_OVERRIDE, and auto discount turns off
     * unless auto_discount_enabled: true is sent with it.
     */
    discount_pct: z.number().int().min(0).max(90).optional(),
  })
  .refine((b) => Object.values(b).some((v) => v !== undefined), { message: "Tidak ada yang diubah" });
export type BatchPatchBody = z.input<typeof BatchPatchBody>;
export type BatchResponse = { batch: MerchantBatchView };

/**
 * POST /api/v1/merchant/surplus/:batchId/photo — raw JPEG body (Content-Type: image/jpeg,
 * at most BATCH_PHOTO_MAX_BYTES), 201. DELETE removes it. Both → BatchPhotoResponse.
 */
export type BatchPhotoResponse = { photo: MerchantBatchPhoto | null; photo_uploads_left: number };

export type TonightPrediction = {
  target_date: string; // YYYY-MM-DD (WIB)
  predicted_surplus_portions: number;
  sellout_probability_at_50pct: number;
  confidence_score: number;
  peak_hour: string; // "HH:MM"
  model_version: string;
  /** Evening (17-23 WIB) rain forecast in mm that the model used; null when unknown. */
  rain_forecast_mm: number | null;
  per_menu: { menu_id: string; menu_name: string; predicted_surplus_portions: number }[];
};

/** GET /api/v1/merchant/dashboard */
export type MerchantDashboard = {
  merchant: MerchantProfile;
  today: {
    revenue_idr: number;
    orders_completed: number;
    orders_pending_pickup: number;
    portions_sold: number;
    /** Portions in today's batches (not cancelled): the "dari N" of "4 dari 9 porsi terjual". */
    portions_published: number;
    food_saved_grams: number;
    co2_avoided_grams: number;
  };
  active_batches: MerchantBatchView[];
  pending_pickups: OrderDetail[];
  ai_prediction: TonightPrediction | null;
};

/** GET /api/v1/merchant/orders?status&date=YYYY-MM-DD → OrdersResponse */
export const MerchantOrdersQuery = z.object({
  status: z.enum([...ORDER_STATUSES, "ACTIVE"]).optional(),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

/** GET /api/v1/merchant/predictions/insights */
export type InsightsResponse = {
  model_version: string;
  week: {
    date: string;
    day_of_week: number;
    predicted_surplus_portions: number;
    sellout_probability_at_50pct: number;
    confidence_score: number;
  }[];
  /** Historical average per weekday × menu (last 4 weeks). */
  heatmap: {
    day_of_week: number; // 0 = Minggu
    menu_id: string;
    menu_name: string;
    avg_surplus_portions: number;
    avg_leftover_portions: number;
  }[];
  advisories: string[];
};

/** GET /api/v1/merchant/analytics?range_days=30 */
export const AnalyticsQuery = z.object({
  range_days: z.coerce.number().int().min(7).max(90).default(30),
});
export type AnalyticsResponse = {
  range_days: number;
  revenue_recovered_idr: number;
  potential_revenue_idr: number;
  portions_published: number;
  portions_sold: number;
  portions_wasted: number;
  sell_through_rate: number; // 0..1
  food_saved_grams: number;
  co2_avoided_grams: number;
  daily: { date: string; revenue_idr: number; portions_sold: number; portions_wasted: number }[];
  top_menus: { menu_id: string; menu_name: string; portions_sold: number; revenue_idr: number }[];
  subscription: { tier: MerchantTier; expires_at: string | null; price_idr: number };
};

/** POST /api/v1/merchant/subscription/upgrade — simulated Rp 50.000 payment, 30 days. */
export type UpgradeResponse = { merchant: MerchantProfile };

/**
 * GET /api/v1/stream/merchant — merchant SSE. Event name "merchant" with
 * MerchantStreamEvent data; ": ping" every 20 s.
 */
export type MerchantStreamEvent =
  | { type: "order.paid"; order_id: string; order_number: string; at: string }
  | { type: "order.completed"; order_id: string; order_number: string; at: string }
  | { type: "order.cancel_requested"; order_id: string; order_number: string; reason: string; at: string }
  | { type: "order.message"; order_id: string; order_number: string; message_id: string; preview: string; at: string }
  | {
      type: "batch.updated";
      batch_id: string;
      available_stock: number;
      discount_pct: number;
      status: BatchStatus;
      lauk_available: string[];
      at: string;
    };

/* ================================================================== */
/* Merchant: wallet & payouts, reviews, cashiers, repeat publish        */
/* ================================================================== */

export type PayoutStatus = "PROCESSING" | "PAID" | "FAILED";
export type PayoutView = {
  id: string;
  amount_idr: number;
  status: PayoutStatus;
  bank_code: string;
  account_masked: string;
  ref: string;
  /** Paid by the simulator (demo data): no money really moved. */
  simulated: boolean;
  requested_at: string;
  paid_at: string | null;
};
/** One line of the wallet history: money in from an order, or out to a payout. */
export type WalletEntry = {
  kind: "ORDER" | "UNCLAIMED" | "PAYOUT";
  /** Positive = in, negative = out. */
  amount_idr: number;
  at: string;
  label: string;
  order_number: string | null;
  payout_status: PayoutStatus | null;
};
/**
 * GET /api/v1/merchant/wallet — owner. Balance, payout destination, the last 30 days of money
 * in (collected online orders, uncollected paid orders) and out (payouts), newest first.
 */
export type WalletResponse = {
  balance_idr: number;
  min_payout_idr: number;
  destination: { bank_code: string; account_masked: string; holder: string | null } | null;
  /** Why "Cairkan" is not possible right now; null when it is. */
  payout_blocked_reason: string | null;
  /** Payouts run through the simulator (demo data). */
  simulated: boolean;
  entries: WalletEntry[];
  payouts: PayoutView[];
};
/** POST /api/v1/merchant/wallet/payouts — owner. → { payout, balance_idr } (201). */
export const PayoutRequestBody = z.object({ amount_idr: z.number().int().min(1).max(100_000_000) });
export type PayoutRequestBody = z.input<typeof PayoutRequestBody>;
export type PayoutResponse = { payout: PayoutView; balance_idr: number };

export type MerchantReviewView = {
  id: string;
  rating: number;
  tags: string[];
  comment: string | null;
  hygiene_rating: number | null;
  portion_full: boolean | null;
  /** First name only. */
  customer_name: string;
  menu_names: string[];
  order_number: string;
  created_at: string;
  reply: string | null;
  replied_at: string | null;
};
/** GET /api/v1/merchant/reviews?filter=all|unreplied|low — owner, newest first. */
export const MerchantReviewsQuery = z.object({
  filter: z.enum(["all", "unreplied", "low"]).default("all"),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type MerchantReviewsResponse = {
  summary: {
    count: number;
    rating_avg: number | null;
    hygiene_avg: number | null;
    hygiene_count: number;
    /** Share of "porsi normal" answers (0..1), null without answers. */
    portion_full_share: number | null;
    portion_answers: number;
    unreplied: number;
  };
  reviews: MerchantReviewView[];
};
/**
 * PUT /api/v1/merchant/reviews/:id/reply — owner; { reply } (empty removes it). Shown under the
 * review on the warung page. 403 DEMO_LOCKED for the shared demo warung. → { review }
 */
export const REVIEW_REPLY_MAX_LENGTH = 300;
export const ReviewReplyBody = z.object({ reply: z.string().trim().max(REVIEW_REPLY_MAX_LENGTH) });
export type ReviewReplyBody = z.input<typeof ReviewReplyBody>;
export type ReviewReplyResponse = { review: MerchantReviewView };

export type CashierView = { user_id: string; full_name: string; phone_number: string | null; added_at: string };
/** GET /api/v1/merchant/staff — owner. */
export type StaffResponse = { cashiers: CashierView[]; max: number };
/**
 * POST /api/v1/merchant/staff — owner adds a cashier by phone number (an account is created
 * when the number has none; the cashier logs in with it by OTP). DELETE /merchant/staff/:userId
 * removes one. 403 DEMO_LOCKED for the shared demo warung. → StaffResponse
 */
export const AddCashierBody = z.object({
  phone_number: phoneNumberSchema,
  full_name: z.string().trim().min(2).max(60).optional(),
});
export type AddCashierBody = z.input<typeof AddCashierBody>;

export type RepeatCandidate = {
  menu_id: string;
  menu_name: string;
  initial_stock: number;
  /** Today's pickup end at yesterday's time of day (WIB). */
  pickup_end_time: string;
};
/**
 * GET /api/v1/merchant/surplus/repeat — owner: yesterday's menus that can be put up again now
 * (not live today, pickup end still ahead). POST publishes all of them with the suggested price.
 */
export type RepeatPreviewResponse = { candidates: RepeatCandidate[] };
export type RepeatPublishResponse = { published: number; skipped: { menu_name: string; reason: string }[] };

/* ================================================================== */
/* Virtual Assistant Chatbot                                           */
/* ================================================================== */

export const ASSISTANT_MESSAGE_MAX_LENGTH = 500;
export const ASSISTANT_HISTORY_MAX_TURNS = 10;

export const AssistantMode = z.enum(["customer", "merchant"]);
export type AssistantMode = z.infer<typeof AssistantMode>;

export const AssistantHistoryTurn = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1).max(2000),
});
export type AssistantHistoryTurn = z.infer<typeof AssistantHistoryTurn>;

/** POST /api/v1/assistant/chat — public for customer mode, merchant/cashier auth for merchant mode. */
export const AssistantRequestBody = z.object({
  message: z
    .string()
    .trim()
    .min(1, "Tulis pertanyaan dulu")
    .max(ASSISTANT_MESSAGE_MAX_LENGTH, `Maksimal ${ASSISTANT_MESSAGE_MAX_LENGTH} karakter`),
  mode: AssistantMode.default("customer"),
  history: z.array(AssistantHistoryTurn).max(ASSISTANT_HISTORY_MAX_TURNS).default([]),
  context: z
    .object({
      lat: lat.optional(),
      lng: lng.optional(),
      radius_m: z.coerce.number().int().min(500).max(50_000).optional(),
      location_label: z.string().trim().max(120).optional(),
      pathname: z.string().trim().max(200).optional(),
    })
    .optional(),
});
export type AssistantRequestBody = z.input<typeof AssistantRequestBody>;

export type AssistantEngine = "gemini" | "openai" | "local-rag";

export type AssistantActionCard =
  | {
      kind: "batch";
      title: string;
      subtitle: string;
      category?: MenuCategory;
      price_idr: number;
      original_price_idr: number;
      discount_pct: number;
      distance_m: number | null;
      available_stock: number;
      href: string;
    }
  | {
      kind: "order";
      title: string;
      subtitle: string;
      status: OrderStatus;
      pickup_code?: string;
      href: string;
    }
  | {
      kind: "prediction";
      title: string;
      subtitle: string;
      portions: number;
      sellout_pct: number;
      model_version: string;
      href: string;
    }
  | {
      kind: "quote";
      title: string;
      subtitle: string;
      recommended_price_idr: number;
      discount_pct: number;
      sellout_pct: number;
      href: string;
    }
  | {
      kind: "link";
      title: string;
      subtitle: string;
      href: string;
    };

export type AssistantResponse = {
  reply: string;
  engine: AssistantEngine;
  model_label: string;
  cards: AssistantActionCard[];
  suggestions: string[];
};

// =====================================================================
// Community Forum (pembeli & penjual/mitra)
// =====================================================================

export const FORUM_TOPICS = ["UMUM", "REKOMENDASI", "PROMO_WARUNG", "TIPS_HEMAT"] as const;
export type ForumTopic = (typeof FORUM_TOPICS)[number];

export const FORUM_TOPIC_LABELS: Record<ForumTopic, string> = {
  UMUM: "Umum",
  REKOMENDASI: "Rekomendasi",
  PROMO_WARUNG: "Promo Warung",
  TIPS_HEMAT: "Tips Hemat",
};

export const FORUM_TITLE_MIN = 3;
export const FORUM_TITLE_MAX = 120;
export const FORUM_POST_MIN = 3;
export const FORUM_POST_MAX = 1500;
export const FORUM_REPLY_MIN = 1;
export const FORUM_REPLY_MAX = 800;

export type ForumAuthorRole = "PEMBELI" | "PENJUAL";

export interface ForumAuthorView {
  user_id: string;
  display_name: string;
  role: ForumAuthorRole;
  merchant_id: string | null;
  merchant_name: string | null;
  merchant_slug: string | null;
  badge_tier: string | null;
}

export interface ForumReplyView {
  id: string;
  post_id: string;
  body: string;
  created_at: string;
  author: ForumAuthorView;
  can_delete: boolean;
}

export interface ForumPostView {
  id: string;
  topic: ForumTopic;
  title: string;
  body: string;
  likes_count: number;
  replies_count: number;
  liked_by_me: boolean;
  created_at: string;
  updated_at: string;
  author: ForumAuthorView;
  can_delete: boolean;
  replies?: ForumReplyView[];
}

export const ForumListQuery = z.object({
  topic: z.enum(FORUM_TOPICS).optional(),
  q: z.string().trim().max(80).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(30),
});
export type ForumListQuery = z.infer<typeof ForumListQuery>;

export const CreateForumPostBody = z.object({
  topic: z.enum(FORUM_TOPICS).default("UMUM"),
  title: z
    .string()
    .trim()
    .min(FORUM_TITLE_MIN, `Judul minimal ${FORUM_TITLE_MIN} karakter`)
    .max(FORUM_TITLE_MAX, `Judul maksimal ${FORUM_TITLE_MAX} karakter`),
  body: z
    .string()
    .trim()
    .min(FORUM_POST_MIN, `Isi diskusi minimal ${FORUM_POST_MIN} karakter`)
    .max(FORUM_POST_MAX, `Isi diskusi maksimal ${FORUM_POST_MAX} karakter`),
});
export type CreateForumPostBody = z.infer<typeof CreateForumPostBody>;

export const CreateForumReplyBody = z.object({
  body: z
    .string()
    .trim()
    .min(FORUM_REPLY_MIN, "Balasan tidak boleh kosong")
    .max(FORUM_REPLY_MAX, `Balasan maksimal ${FORUM_REPLY_MAX} karakter`),
});
export type CreateForumReplyBody = z.infer<typeof CreateForumReplyBody>;

export type ForumListResponse = {
  posts: ForumPostView[];
  total: number;
};

export type ForumPostResponse = {
  post: ForumPostView;
};

export type ForumReplyResponse = {
  reply: ForumReplyView;
  replies_count: number;
};

export type ForumLikeResponse = {
  liked: boolean;
  likes_count: number;
};
