/**
 * Domain & business constants — blueprint_sisa_saji.md "Konstanta Domain & Bisnis".
 * Change values here, not inline in features.
 */

/** Geo-discovery radius (meters). */
export const DEFAULT_SEARCH_RADIUS_M = 2000;
export const MAX_SEARCH_RADIUS_M = 10000;
export const EXPANDED_RADIUS_OPTIONS_M = [2000, 5000, 10000] as const;

/** Main surplus interception window (merchant local time). */
export const SURPLUS_WINDOW_START = "20:00";
export const SURPLUS_WINDOW_END = "23:00";

/** Platform service fee per successful transaction (IDR). */
export const PLATFORM_COMMISSION_MIN_IDR = 1000;
export const PLATFORM_COMMISSION_MAX_IDR = 2000;
export const PLATFORM_COMMISSION_DEFAULT_IDR = 1500;

/** Merchant premium subscription (priority ranking + verified badge). */
export const MERCHANT_PREMIUM_PRICE_IDR = 50_000;

/** Environmental impact factors. */
export const DEFAULT_PORTION_WEIGHT_GRAMS = 200;
/**
 * 2.5 kg CO2e per 1 kg food waste avoided: FAO (2013) Food Wastage Footprint puts the
 * carbon footprint of 1.3 Gt of uneaten food at 3.3 Gt CO2e (≈ 2.5 kg per kg).
 */
export const CO2E_PER_KG_FOOD = 2.5;
/** One mature tree absorbs ~22.24 kg CO2 per year (proposal ratio 912 t ≈ 41,000 trees). */
export const CO2_KG_PER_TREE_YEAR = 22.24;

/** Checkout. */
export const PAYMENT_TTL_SECONDS = 600; // 10-minute stock lock / QRIS validity
export const PICKUP_CODE_LENGTH = 4;
export const PICKUP_CODE_PREFIX = "SJ-";

/**
 * Every "bayar di warung" ticket (any warung) reserves portions without any payment, so the
 * hold is short: the ticket expires (portions back on the shelf) this long after checkout,
 * and never later than the batch's pickup end time.
 */
export const PAY_AT_WARUNG_HOLD_MINUTES = 30;
/** Under this many minutes left, the buyer's cash-ticket banner turns red. */
export const CASH_HOLD_URGENT_MINUTES = 10;
/** Most portions one buyer may hold on an open "bayar di warung" ticket (one ticket per warung). */
export const PAY_AT_WARUNG_MAX_PORTIONS = 3;
/** Tickets a buyer let lapse (or the warung marked "tidak datang") within the window before new tickets are refused. */
export const PAY_AT_WARUNG_NO_SHOW_LIMIT = 2;
export const PAY_AT_WARUNG_NO_SHOW_WINDOW_DAYS = 7;
/** cancel_reason of a pay-at-warung ticket nobody collected before its hold ended. */
export const PAY_AT_WARUNG_EXPIRED_REASON = "Tiket tidak diambil sebelum batas waktu, jadi porsinya dikembalikan ke warung.";
/**
 * Why a warung may cancel an unpaid "bayar di warung" ticket. `reason` is the stored
 * cancel_reason (the warung reads it); `buyer` is how the buyer's own ticket says it.
 */
export const MERCHANT_TICKET_CANCEL_REASONS = {
  NO_SHOW: {
    label: "Tidak datang",
    reason: "Warung membatalkan tiket karena pembeli tidak datang.",
    buyer: "Warung membatalkan tiketmu karena kamu belum datang. Ini dihitung sebagai tiket tidak diambil.",
  },
  OUT_OF_STOCK: {
    label: "Stok habis",
    reason: "Warung membatalkan tiket karena stoknya habis.",
    buyer: "Stok warung habis, jadi tiketmu dibatalkan. Ini tidak dihitung sebagai tiket tidak diambil.",
  },
} as const;
export type MerchantTicketCancelReason = keyof typeof MERCHANT_TICKET_CANCEL_REASONS;

/**
 * A paid online order (QRIS or e-wallet) that ends cancelled is refunded in full. The stored
 * cancel_reason says who ended it; `buyer` is the sentence on the buyer's order.
 */
export const PAID_ORDER_CANCEL_REASONS = {
  OUT_OF_STOCK: {
    reason: "Warung membatalkan pesanan karena stoknya habis.",
    buyer: "Stok warung habis, jadi pesananmu dibatalkan. Pembayaranmu dikembalikan penuh.",
  },
  BUYER_APPROVED: {
    reason: "Dibatalkan atas permintaan pembeli, disetujui warung.",
    buyer: "Warung menyetujui permintaan batalmu. Pembayaranmu dikembalikan penuh.",
  },
  BUYER_UNANSWERED: {
    reason: "Dibatalkan atas permintaan pembeli. Warung tidak menanggapi sebelum batas ambil.",
    buyer: "Warung belum menanggapi permintaan batalmu sampai batas ambil, jadi pesananmu dibatalkan. Pembayaranmu dikembalikan penuh.",
  },
} as const;

/** Cancel reasons the warung chose because the food ran out: never counted against the buyer. */
export const WARUNG_OUT_OF_STOCK_REASONS: readonly string[] = [
  MERCHANT_TICKET_CANCEL_REASONS.OUT_OF_STOCK.reason,
  PAID_ORDER_CANCEL_REASONS.OUT_OF_STOCK.reason,
];

/**
 * Why a buyer asks to cancel an order they already paid online. The warung must confirm
 * (it may have set the portions aside); "Alasan lain" needs a note.
 */
export const CANCEL_REQUEST_REASONS = {
  CANNOT_COME: "Tidak sempat datang",
  WRONG_ORDER: "Salah pesan",
  CHANGED_MIND: "Berubah pikiran",
  OTHER: "Alasan lain",
} as const;
export type CancelRequestReasonCode = keyof typeof CANCEL_REQUEST_REASONS;
export const CANCEL_REQUEST_NOTE_MAX = 200;

/**
 * "Tidak datang" is only true near the end of the hold: the buyer was promised the portions
 * until the hold end, and the cancel counts towards their no-show limit. It opens in the last
 * PAY_AT_WARUNG_NO_SHOW_LAST_MINUTES, and never before half of the hold has passed.
 * ("Stok habis" is allowed at any time.)
 */
export const PAY_AT_WARUNG_NO_SHOW_LAST_MINUTES = 15;
export function noShowCancelOpensAt(createdAt: string | Date, holdEnd: string | Date): Date {
  const start = new Date(createdAt).getTime();
  const end = new Date(holdEnd).getTime();
  return new Date(Math.max(end - PAY_AT_WARUNG_NO_SHOW_LAST_MINUTES * 60_000, start + (end - start) / 2));
}

/** True when the warung cancelled the order on its own (a ticket reason, or a paid order out of stock). */
export function isCancelledByWarung(cancelReason: string | null | undefined): boolean {
  return (
    Object.values(MERCHANT_TICKET_CANCEL_REASONS).some((r) => r.reason === cancelReason) ||
    cancelReason === PAID_ORDER_CANCEL_REASONS.OUT_OF_STOCK.reason
  );
}

/** The stored cancel_reason as the buyer's own ticket says it (unchanged when not a ticket reason). */
export function buyerCancelText(cancelReason: string | null | undefined): string | null {
  if (!cancelReason) return null;
  if (cancelReason === PAY_AT_WARUNG_EXPIRED_REASON) {
    return "Tiketmu tidak diambil sebelum batas waktu, jadi porsinya dikembalikan ke warung. Ini dihitung sebagai tiket tidak diambil.";
  }
  return (
    [...Object.values(MERCHANT_TICKET_CANCEL_REASONS), ...Object.values(PAID_ORDER_CANCEL_REASONS)].find(
      (r) => r.reason === cancelReason,
    )?.buyer ?? cancelReason
  );
}

/**
 * Chat between the buyer and the warung about one order. Open while the order waits to be
 * collected (paid, or a "bayar di warung" ticket); read-only afterwards. Quick replies cover
 * the usual pickup messages so nobody has to type at the counter.
 */
export const ORDER_CHAT_MAX_LENGTH = 500;
export const ORDER_CHAT_RATE_LIMIT = 20;
export const ORDER_CHAT_RATE_WINDOW_MINUTES = 10;
export const ORDER_CHAT_QUICK_REPLIES = {
  CUSTOMER: ["Saya sedang di jalan", "Sudah sampai di warung", "Bisa tunggu sebentar?"],
  MERCHANT: ["Pesanan sudah siap", "Ditunggu ya", "Warung tutup sebentar lagi"],
} as const;

/** Smallest wallet payout ("Cairkan saldo"). */
export const PAYOUT_MIN_IDR = 10_000;
/** Cashier accounts per warung (scan + pickup queue + buyer chat only). */
export const MAX_CASHIERS_PER_WARUNG = 5;

/** Distance copy: "bisa jalan kaki" up to WALKABLE_DISTANCE_M, "N mnt jalan kaki" up to WALK_MINUTES_COPY_MAX_M. */
export const WALKABLE_DISTANCE_M = 500;
export const WALK_MINUTES_COPY_MAX_M = 1500;

/** /discover quick filters (client-side over the fetched radius): "< 500 m", "< 1 km", "Harga ≤ Rp 12.000", "Diskon ≥ 30%". */
export const QUICK_FILTER_NEAR_M = 500;
export const QUICK_FILTER_MID_M = 1000;
export const CEBAN_MIN_PRICE_IDR = 10_000;
export const CEBAN_MAX_PRICE_IDR = 12_000;
export const QUICK_FILTER_MIN_DISCOUNT_PCT = 30;

/**
 * Hygiene and portion signals come from reviews only, and are shown (server returns
 * non-null) once at least this many reviews answered the question.
 */
export const TRUST_SIGNAL_MIN_REVIEWS = 10;
/** From this share of "Ya, kenyang" answers the portion reads "Porsi normal {pct}%". */
export const PORTION_KENYANG_MIN_PCT = 90;

/** "Titip Antar Kolektif" fee shown on the legacy waiting list. */
export const COLLECTIVE_DELIVERY_FEE_DISPLAY_IDR = 2_500;

/** Distance-based delivery fee (Rp 3.000 base up to 1 km, +Rp 1.500/km rounded to Rp 500, capped at Rp 15.000). */
export const DELIVERY_BASE_FEE_IDR = 3_000;
export const DELIVERY_PER_KM_FEE_IDR = 1_500;
export const DELIVERY_DEFAULT_FEE_IDR = 5_000;
export const DELIVERY_MAX_FEE_IDR = 15_000;
export const DELIVERY_BASE_DISTANCE_M = 1_000;

/** Batch photos ("Foto etalase malam ini"). The client re-encodes to JPEG under the target size. */
export const BATCH_PHOTO_MAX_BYTES = 400 * 1024;
export const BATCH_PHOTO_TARGET_BYTES = 250 * 1024;
export const BATCH_PHOTO_MAX_EDGE_PX = 1280;
/** Server limits on the decoded size (a small JPEG can declare a huge canvas). */
export const BATCH_PHOTO_MAX_DIMENSION_PX = 2560;
export const BATCH_PHOTO_MAX_PIXELS = 4_000_000;
/** Uploads per batch, replaced and deleted photos included. */
export const BATCH_PHOTO_MAX_UPLOADS = 5;
/** Uploads per warung per rolling hour. */
export const BATCH_PHOTO_MAX_UPLOADS_PER_HOUR = 20;
/** Demo-account photos are visible to demo sessions and the owner only, and only this long. */
export const DEMO_BATCH_PHOTO_TTL_MINUTES = 60;
/** Live demo-account photos across all demo uploads. */
export const DEMO_BATCH_PHOTO_MAX_LIVE = 15;

/** Menu contents ("Isi porsi") and lauk options. */
export const MENU_CONTENTS_MAX = 12;
export const LAUK_OPTIONS_MAX = 8;
export const MENU_ITEM_MAX_LEN = 40;

/**
 * "Notifikasi Jam Lapar": one push per device per WIB night when a pilot warung within
 * HUNGER_ALERT_RADIUS_M opens its night discount, between HUNGER_ALERT_WINDOW_START and
 * SURPLUS_WINDOW_END; the digest job runs from HUNGER_ALERT_HOUR until HUNGER_DIGEST_UNTIL.
 */
export const HUNGER_ALERT_RADIUS_M = 500;
export const HUNGER_ALERT_HOUR = "20:00";
export const HUNGER_ALERT_WINDOW_START = "20:00";
export const HUNGER_DIGEST_UNTIL = "21:30";
export const HUNGER_TEST_COOLDOWN_SECONDS = 60;

/** Dynamic Discount Optimizer bounds. */
export const DISCOUNT_BASELINE_PCT = 50;
export const DISCOUNT_MIN_PCT = 40;
export const DISCOUNT_MAX_PCT = 75;
export const PRICE_ROUNDING_IDR = 500;
/** Conversion rate assumed for merchants without history (cold start). */
export const COLD_START_CONVERSION_RATE = 0.65;

/** Loyalty badge thresholds (grams of food saved). */
export const BADGE_TIERS = [
  { tier: "SURPLUS_ROOKIE", minFoodSavedGrams: 0 },
  { tier: "SURPLUS_SAVER", minFoodSavedGrams: 2_000 },
  { tier: "SURPLUS_HERO", minFoodSavedGrams: 5_000 },
] as const;

export const APP_TIMEZONE = "Asia/Jakarta";

/**
 * Quick-pick search points: campus areas across Indonesia, grouped by region
 * (approximate centroids). Bogor is the platform's home base, so its hubs come
 * first and CAMPUSES[0] (IPB Dramaga) is the app's default search point.
 * `city` groups hubs in one city (three Bogor hubs, two in Yogyakarta); `tz` is
 * the local time zone, since surplus hours are local evening time.
 */
export const CAMPUSES = [
  { id: "ipb", name: "IPB Dramaga, Bogor", region: "Bogor", lat: -6.5568, lng: 106.7313, city: "Bogor", tz: "WIB" },
  { id: "bogor", name: "Kota Bogor (Baranangsiang)", region: "Bogor", lat: -6.6016, lng: 106.8058, city: "Bogor", tz: "WIB" },
  { id: "cibinong", name: "Cibinong, Kab. Bogor", region: "Bogor", lat: -6.4816, lng: 106.8541, city: "Bogor", tz: "WIB" },
  { id: "ui", name: "UI Depok", region: "Jabodetabek", lat: -6.3628, lng: 106.8269, city: "Depok", tz: "WIB" },
  { id: "unj", name: "UNJ Rawamangun, Jakarta", region: "Jabodetabek", lat: -6.1935, lng: 106.8789, city: "Jakarta", tz: "WIB" },
  { id: "itb", name: "ITB Bandung", region: "Jawa Barat", lat: -6.8915, lng: 107.6107, city: "Bandung", tz: "WIB" },
  { id: "unpad", name: "UNPAD Jatinangor", region: "Jawa Barat", lat: -6.9261, lng: 107.7748, city: "Jatinangor", tz: "WIB" },
  { id: "ugm", name: "UGM Yogyakarta", region: "DI Yogyakarta", lat: -7.7713, lng: 110.3775, city: "Yogyakarta", tz: "WIB" },
  { id: "uny", name: "UNY Yogyakarta", region: "DI Yogyakarta", lat: -7.7756, lng: 110.3866, city: "Yogyakarta", tz: "WIB" },
  { id: "undip", name: "UNDIP Tembalang, Semarang", region: "Jawa Tengah", lat: -7.0506, lng: 110.4381, city: "Semarang", tz: "WIB" },
  { id: "uns", name: "UNS Surakarta", region: "Jawa Tengah", lat: -7.5598, lng: 110.8565, city: "Surakarta", tz: "WIB" },
  { id: "its", name: "ITS Surabaya", region: "Jawa Timur", lat: -7.2819, lng: 112.7949, city: "Surabaya", tz: "WIB" },
  { id: "ub", name: "UB Malang", region: "Jawa Timur", lat: -7.9526, lng: 112.6145, city: "Malang", tz: "WIB" },
  { id: "usu", name: "USU Medan", region: "Sumatera Utara", lat: 3.562, lng: 98.6563, city: "Medan", tz: "WIB" },
  { id: "unand", name: "UNAND Padang", region: "Sumatera Barat", lat: -0.9146, lng: 100.46, city: "Padang", tz: "WIB" },
  { id: "unsri", name: "UNSRI Bukit Besar, Palembang", region: "Sumatera Selatan", lat: -2.9855, lng: 104.7322, city: "Palembang", tz: "WIB" },
  { id: "untan", name: "UNTAN Pontianak", region: "Kalimantan Barat", lat: -0.0592, lng: 109.3459, city: "Pontianak", tz: "WIB" },
  { id: "unud", name: "Universitas Udayana, Denpasar", region: "Bali", lat: -8.6724, lng: 115.2187, city: "Denpasar", tz: "WITA" },
  { id: "unhas", name: "UNHAS Tamalanrea, Makassar", region: "Sulawesi Selatan", lat: -5.1323, lng: 119.488, city: "Makassar", tz: "WITA" },
  { id: "unsrat", name: "UNSRAT Manado", region: "Sulawesi Utara", lat: 1.4559, lng: 124.8263, city: "Manado", tz: "WITA" },
  { id: "uncen", name: "UNCEN Abepura, Jayapura", region: "Papua", lat: -2.61, lng: 140.6598, city: "Jayapura", tz: "WIT" },
] as const;

/** The platform's home region: its hubs lead every list and get the most demo data. */
export const HOME_REGION = "Bogor";

export type CampusId = (typeof CAMPUSES)[number]["id"];
export type Campus = (typeof CAMPUSES)[number];
export type CampusRegion = Campus["region"];

/** OTP login. */
export const OTP_LENGTH = 6;
export const OTP_TTL_SECONDS = 300;
export const OTP_MAX_ATTEMPTS = 5;
/** Max OTP requests per identifier per 10 minutes. */
export const OTP_MAX_REQUESTS_PER_WINDOW = 5;
/**
 * Once codes are really sent (WhatsApp/email cost money and a flood gets the sender
 * number banned): max requests per client (IP address) per 10 minutes, and for the
 * whole app per hour. Not applied in dev mode, where nothing is sent.
 */
export const OTP_MAX_REQUESTS_PER_CLIENT_WINDOW = 10;
export const OTP_MAX_SENDS_PER_HOUR = 300;

/** Presence: a device counts as "active" for this long after its last ping. */
export const PRESENCE_ACTIVE_MINUTES = 30;

/** Dynamic Discount Optimizer worker cadence (blueprint: every 5 minutes). */
export const ESCALATION_INTERVAL_MINUTES = 5;

/** Demo vouchers (platform-funded). Replace with a vouchers table when needed. */
export const DEMO_VOUCHERS = [
  { code: "HEMAT2K", title: "Potongan Rp 2.000 (min. Rp 10.000)", discount_idr: 2000, min_subtotal_idr: 10000 },
  { code: "HEMAT1K", title: "Potongan Rp 1.000 tanpa minimal belanja", discount_idr: 1000, min_subtotal_idr: 0 },
  { code: "BAWABEKAL", title: "Potongan Rp 1.500 bawa wadah sendiri", discount_idr: 1500, min_subtotal_idr: 8000 },
] as const;
