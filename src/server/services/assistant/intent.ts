/**
 * Pure intent classification and entity extraction for the Larisin Virtual Assistant.
 * No database or server-only imports so it can be unit-tested directly.
 */
import type { AssistantMode, MenuCategory } from "@/lib/contracts";
import { CEBAN_MAX_PRICE_IDR } from "@/lib/constants";

export type CustomerIntent = "FIND_FOOD" | "MY_ORDERS" | "MY_IMPACT" | "HOW_IT_WORKS" | "GREETING" | "GENERAL_HELP";

export type MerchantIntent =
  | "PREDICTION_INSIGHT"
  | "PRICE_SIMULATION"
  | "DASHBOARD_STATUS"
  | "REPEAT_YESTERDAY"
  | "WALLET_REVIEWS"
  | "HOW_IT_WORKS"
  | "GREETING"
  | "GENERAL_HELP";

export type DiscoverSortChoice = "priority_distance" | "distance" | "discount" | "closing_soon" | "price";

export type ParsedAssistantIntent = {
  mode: AssistantMode;
  intent: CustomerIntent | MerchantIntent;
  maxPriceIdr: number | null;
  maxDistanceM: number | null;
  category: Exclude<MenuCategory, "MYSTERY_BAG"> | null;
  sort: DiscoverSortChoice;
  searchQuery: string | null;
  simulatedStock: number | null;
  simulatedClosingMinutes: number | null;
};

const STOP_WORDS = new Set([
  "ada",
  "apa",
  "apakah",
  "yang",
  "di",
  "ke",
  "dari",
  "untuk",
  "buat",
  "sama",
  "dengan",
  "dan",
  "atau",
  "tolong",
  "carikan",
  "cari",
  "mau",
  "ingin",
  "pengen",
  "butuh",
  "lagi",
  "dong",
  "nih",
  "yah",
  "ya",
  "min",
  "kak",
  "bot",
  "asisten",
  "larisin",
  "dekat",
  "terdekat",
  "sekitar",
  "sini",
  "murah",
  "termurah",
  "hemat",
  "diskon",
  "promo",
  "kilat",
  "makanan",
  "makan",
  "menu",
  "porsi",
  "surplus",
  "bisa",
  "boleh",
  "bawah",
  "maks",
  "maksimal",
  "kurang",
  "sampai",
  "harga",
  "rp",
  "ribu",
  "rb",
  "k",
  "ceban",
  "malam",
  "ini",
  "tutup",
  "jalan",
  "kaki",
  "rekomendasi",
  "saran",
  "warung",
  "penjual",
  "toko",
  "meter",
  "km",
  "m",
]);

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s.,:/-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function hasAny(text: string, terms: readonly string[]): boolean {
  return terms.some((t) => text.includes(t));
}

function hasWord(text: string, words: readonly string[]): boolean {
  const tokens = text.split(/\s+/);
  return words.some((w) => tokens.includes(w));
}

/** Extracts an Indonesian price ceiling (e.g. "12rb", "15 ribu", "rp 10.000", "ceban", "12k"). */
export function extractMaxPriceIdr(normalized: string): number | null {
  if (/\bceban\b/.test(normalized)) return CEBAN_MAX_PRICE_IDR;
  const matchK = normalized.match(/(?:rp\.?\s*)?(\d+(?:[.,]\d+)?)\s*(?:rb|ribu|k)\b/);
  if (matchK) {
    const val = Number(matchK[1].replace(",", "."));
    if (Number.isFinite(val) && val > 0) return Math.round(val * 1000);
  }
  const matchRp = normalized.match(/(?:rp\.?\s*|di\s*bawah\s+|maks(?:imal)?\s+|budget\s+|under\s+)(\d{1,3}(?:[.,]\d{3})+|\d{4,6})\b/);
  if (matchRp) {
    const rawDigits = matchRp[1].replace(/[.,]/g, "");
    const val = Number(rawDigits);
    if (Number.isFinite(val) && val >= 1000 && val <= 500_000) return val;
  }
  if (/\b(murah|termurah|hemat|budget|pas-pasan|akhir bulan)\b/.test(normalized)) {
    return CEBAN_MAX_PRICE_IDR;
  }
  return null;
}

/** Extracts a distance limit in meters (e.g. "500 m", "1 km", "jalan kaki"). */
export function extractMaxDistanceM(normalized: string): number | null {
  const kmMatch = normalized.match(/(\d+(?:[.,]\d+)?)\s*km\b/);
  if (kmMatch) {
    const km = Number(kmMatch[1].replace(",", "."));
    if (Number.isFinite(km) && km > 0) return Math.min(10_000, Math.round(km * 1000));
  }
  const mMatch = normalized.match(/(\d{2,4})\s*(?:m|meter)\b/);
  if (mMatch) {
    const m = Number(mMatch[1]);
    if (Number.isFinite(m) && m >= 100) return Math.min(10_000, m);
  }
  if (/\bjalan\s*kaki\b/.test(normalized)) return 500;
  return null;
}

function extractCategory(normalized: string): Exclude<MenuCategory, "MYSTERY_BAG"> | null {
  if (hasAny(normalized, ["vegan", "vegetarian", "plant based", "nabati"])) return "MAKANAN_VEGAN";
  if (hasAny(normalized, ["roti", "pastry", "bakery", "croissant", "donat", "kue"])) return "ROTI_PASTRY";
  if (hasAny(normalized, ["minuman", "minum", "kopi", "teh", "boba", "jus", "es "])) return "MINUMAN";
  if (hasAny(normalized, ["snack", "cemilan", "camilan", "gorengan", "makanan ringan"])) return "MAKANAN_RINGAN";
  if (hasAny(normalized, ["bahan makanan", "sayuran", "sembako", "mentah"])) return "BAHAN_MAKANAN";
  if (hasAny(normalized, ["makanan berat", "lauk berat"])) return "MAKANAN_BERAT";
  return null;
}

function extractSort(normalized: string): DiscoverSortChoice {
  if (hasAny(normalized, ["terdekat", "paling dekat", "dekat sini", "jalan kaki"])) return "distance";
  if (hasAny(normalized, ["diskon", "kilat", "potongan", "paling besar"])) return "discount";
  if (hasAny(normalized, ["segera tutup", "mau tutup", "hampir habis", "bentar lagi"])) return "closing_soon";
  if (hasAny(normalized, ["termurah", "paling murah", "murah", "ceban", "hemat"])) return "price";
  return "priority_distance";
}

function extractSearchQuery(normalized: string, category: Exclude<MenuCategory, "MYSTERY_BAG"> | null): string | null {
  // Strip numeric price/distance patterns before picking dish or warung keywords.
  const cleaned = normalized
    .replace(/(?:rp\.?\s*)?\d+(?:[.,]\d+)?\s*(?:rb|ribu|k|km|meter|m)\b/g, " ")
    .replace(/\b\d+\b/g, " ");
  const tokens = cleaned
    .split(/\s+/)
    .map((t) => t.replace(/^[.,:/-]+|[.,:/-]+$/g, ""))
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
  // If user only named a broad category word like "vegan" or "minuman", rely on category filter instead of ILIKE.
  if (!tokens.length) return null;
  if (
    category &&
    tokens.length === 1 &&
    ["vegan", "vegetarian", "minuman", "minum", "roti", "pastry", "snack", "cemilan", "camilan"].includes(tokens[0])
  ) {
    return null;
  }
  return tokens.slice(0, 3).join(" ");
}

function extractPortionCount(normalized: string): number | null {
  const m = normalized.match(/(?:stok|sisa|pasang|jumlah|sebanyak|ada)?\s*(\d{1,3})\s*(?:porsi|kotak|bungkus|paket|buah|pcs)\b/);
  if (m) {
    const n = Number(m[1]);
    if (n >= 1 && n <= 500) return n;
  }
  const alt = normalized.match(/\b(?:stok|porsi)\s*(\d{1,3})\b/);
  if (alt) {
    const n = Number(alt[1]);
    if (n >= 1 && n <= 500) return n;
  }
  return null;
}

function extractClosingMinutes(normalized: string): number | null {
  const minMatch = normalized.match(/(\d{1,3})\s*menit/);
  if (minMatch) {
    const m = Number(minMatch[1]);
    if (m >= 10 && m <= 720) return m;
  }
  const hrMatch = normalized.match(/(\d+(?:[.,]\d+)?)\s*jam\s*(?:lagi|sebelum tutup)?/);
  if (hrMatch) {
    const h = Number(hrMatch[1].replace(",", "."));
    if (h > 0 && h <= 12) return Math.round(h * 60);
  }
  return null;
}

/**
 * Classifies a user message into an intent and extracts structured filters/parameters
 * for either customer discovery/orders/impact or merchant predictions/pricing/dashboard.
 */
export function parseAssistantIntent(message: string, mode: AssistantMode): ParsedAssistantIntent {
  const norm = normalize(message);
  const maxPriceIdr = extractMaxPriceIdr(norm);
  const maxDistanceM = extractMaxDistanceM(norm);
  const category = extractCategory(norm);
  const sort = extractSort(norm);
  const simulatedStock = extractPortionCount(norm);
  const simulatedClosingMinutes = extractClosingMinutes(norm);

  const isGreeting =
    hasWord(norm, ["halo", "hai", "hi", "hello", "pagi", "siang", "sore", "malam", "assalamualaikum", "makasih", "terima"]) &&
    norm.split(/\s+/).length <= 5;

  if (mode === "merchant") {
    let intent: MerchantIntent = "GENERAL_HELP";
    if (hasAny(norm, ["saran harga", "simulasi", "diskon berapa", "harga jual", "quote", "kalau pasang", "kalau stok"])) {
      intent = "PRICE_SIMULATION";
    } else if (
      hasAny(norm, [
        "prediksi",
        "perkiraan",
        "lightgbm",
        "hujan",
        "cuaca",
        "heatmap",
        "minggu ini",
        "sering sisa",
        "paling sisa",
        "kurangi produksi",
        "rekomendasi produksi",
      ])
    ) {
      intent = "PREDICTION_INSIGHT";
    } else if (hasAny(norm, ["kemarin", "ulang", "pasang lagi"])) {
      intent = "REPEAT_YESTERDAY";
    } else if (hasAny(norm, ["saldo", "cair", "pencairan", "payout", "dompet", "ulasan", "rating", "review", "kebersihan"])) {
      intent = "WALLET_REVIEWS";
    } else if (
      hasAny(norm, ["hari ini", "omzet", "pendapatan", "penjualan", "pesanan", "antrean", "stok aktif", "ringkasan", "performa", "laku"])
    ) {
      intent = "DASHBOARD_STATUS";
    } else if (hasAny(norm, ["cara kerja", "kasir", "staf", "uji coba", "harga lantai", "auto diskon", "otomatis"])) {
      intent = "HOW_IT_WORKS";
    } else if (isGreeting) {
      intent = "GREETING";
    } else if (simulatedStock !== null) {
      intent = "PRICE_SIMULATION";
    }

    return {
      mode,
      intent,
      maxPriceIdr,
      maxDistanceM,
      category,
      sort,
      searchQuery: null,
      simulatedStock,
      simulatedClosingMinutes,
    };
  }

  // Customer mode
  let intent: CustomerIntent = "GENERAL_HELP";
  const hasOrderSignal =
    hasAny(norm, ["pesanan saya", "pesanan ku", "pesananku", "order saya", "tiket saya", "kode ambil", "kode pickup", "sj-"]) ||
    (hasAny(norm, ["pesanan", "tiket", "status", "kode"]) && !hasAny(norm, ["cara pesan", "cari"]));
  const hasImpactSignal = hasAny(norm, ["dampak", "co2", "karbon", "pohon", "poin", "lencana", "badge", "diselamatkan", "hemat saya"]);
  const hasHowSignal = hasAny(norm, [
    "cara kerja",
    "cara pesan",
    "cara bayar",
    "bagaimana",
    "gimana cara",
    "jam lapar",
    "ongkir",
    "bayar di warung",
    "tunai",
    "qris",
    "apa itu larisin",
  ]);
  const hasFoodSignal =
    Boolean(category) ||
    maxPriceIdr !== null ||
    maxDistanceM !== null ||
    hasAny(norm, [
      "cari",
      "rekomendasi",
      "makan",
      "makanan",
      "lapar",
      "warung",
      "menu",
      "diskon",
      "kilat",
      "murah",
      "hemat",
      "ceban",
      "terdekat",
      "dekat",
      "promo",
      "ayam",
      "nasi",
      "soto",
      "bakso",
      "mie",
      "rendang",
      "goreng",
      "geprek",
      "sate",
      "bubur",
      "martabak",
    ]);

  if (hasOrderSignal) intent = "MY_ORDERS";
  else if (hasImpactSignal) intent = "MY_IMPACT";
  else if (hasHowSignal) intent = "HOW_IT_WORKS";
  else if (hasFoodSignal) intent = "FIND_FOOD";
  else if (isGreeting) intent = "GREETING";
  else if (norm.split(/\s+/).length >= 1) intent = "FIND_FOOD";

  const searchQuery = intent === "FIND_FOOD" ? extractSearchQuery(norm, category) : null;

  return {
    mode,
    intent,
    maxPriceIdr,
    maxDistanceM,
    category,
    sort,
    searchQuery,
    simulatedStock,
    simulatedClosingMinutes,
  };
}
