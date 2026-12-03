/**
 * Grounded local AI responder for the Larisin Virtual Assistant.
 * Builds conversational Indonesian replies, interactive action cards, and follow-up
 * suggestions strictly from real PostgreSQL/PostGIS, LightGBM, and pricing quote data.
 */
import type { AssistantActionCard, BatchCard, OrderDetail } from "@/lib/contracts";
import { BADGE_LABELS, formatDistance } from "@/components/customer/lib/format";
import { PICKUP_CODE_PREFIX } from "@/lib/constants";
import { ORDER_STATUS_LABELS } from "@/lib/contracts";
import { formatKg } from "@/lib/impact";
import { formatClockId, formatIdr } from "@/lib/time";
import type { AssistantRetrievedContext, CustomerAssistantContext, MerchantAssistantContext } from "./context";
import type { ParsedAssistantIntent } from "./intent";

export type LocalAssistantOutput = {
  reply: string;
  cards: AssistantActionCard[];
  suggestions: string[];
};

const CUSTOMER_DEFAULT_SUGGESTIONS = [
  "Cari makan hemat maks Rp 12.000",
  "Menu terdekat di bawah 500 m",
  "Cek pesanan aktif saya",
  "Lihat dampak pangan saya",
];

const MERCHANT_DEFAULT_SUGGESTIONS = [
  "Prediksi surplus malam ini",
  "Simulasi saran harga 8 porsi",
  "Ringkasan penjualan hari ini",
  "Menu kemarin yang bisa dipasang lagi",
];

function batchCard(b: BatchCard): AssistantActionCard {
  const dist = b.distance_m !== null ? formatDistance(b.distance_m) : "";
  const clock = formatClockId(b.pickup_end_time);
  const parts = [b.merchant_name, dist, `Sisa ${b.available_stock} porsi`, `Ambil sebelum ${clock}`].filter(Boolean);
  return {
    kind: "batch",
    title: b.menu_name,
    subtitle: parts.join(" · "),
    category: b.category,
    price_idr: b.selling_price_idr,
    original_price_idr: b.original_price_idr,
    discount_pct: b.discount_pct,
    distance_m: b.distance_m,
    available_stock: b.available_stock,
    href: `/warung/${b.merchant_slug}`,
  };
}

function orderCard(o: OrderDetail): AssistantActionCard {
  const code = `${PICKUP_CODE_PREFIX}${o.pickup_code}`;
  const mode = o.fulfillment_method === "DELIVERY" ? "Diantar kurir" : "Ambil sendiri";
  return {
    kind: "order",
    title: `${o.merchant.name} (${o.order_number})`,
    subtitle: `${ORDER_STATUS_LABELS[o.status]} · ${mode} · ${formatIdr(o.total_customer_paid_idr)}`,
    status: o.status,
    pickup_code: o.status === "READY_FOR_PICKUP" || o.status === "PAID" || o.status === "OUT_FOR_DELIVERY" ? code : undefined,
    href: `/orders/${o.id}`,
  };
}

function formatBatchListLines(batches: BatchCard[]): string {
  return batches
    .slice(0, 3)
    .map((b, i) => {
      const dist = b.distance_m !== null ? ` (${formatDistance(b.distance_m)})` : "";
      return `${i + 1}. ${b.menu_name} di ${b.merchant_name}${dist}: ${formatIdr(b.selling_price_idr)} (hemat ${b.discount_pct}%, sisa ${b.available_stock} porsi).`;
    })
    .join("\n");
}

function respondCustomer(parsed: ParsedAssistantIntent, ctx: CustomerAssistantContext): LocalAssistantOutput {
  if (parsed.intent === "GREETING") {
    const greetingName = ctx.userName ? ` ${ctx.userName.split(" ")[0]}` : "";
    const liveNote =
      ctx.matchedBatches.length > 0
        ? `Saat ini ada ${ctx.totalLiveMerchants} warung dengan porsi surplus aktif di sekitar ${ctx.locationLabel}.`
        : `Lokasi aktifmu di ${ctx.locationLabel}.`;
    return {
      reply: `Halo${greetingName}! Saya Asisten Larisin. ${liveNote} Kamu bisa tanya menu hemat terdekat, status pesanan, atau dampak panganmu.`,
      cards: ctx.matchedBatches.slice(0, 2).map(batchCard),
      suggestions: CUSTOMER_DEFAULT_SUGGESTIONS,
    };
  }

  if (parsed.intent === "MY_ORDERS") {
    if (!ctx.isLoggedIn) {
      return {
        reply: "Untuk melihat pesanan dan kode pengambilanmu, silakan masuk terlebih dahulu menggunakan nomor WhatsApp atau email.",
        cards: [{ kind: "link", title: "Masuk ke akun", subtitle: "Lihat tiket QR dan status pesanan", href: "/auth/login?next=/orders" }],
        suggestions: ["Cari makan hemat maks Rp 12.000", "Bagaimana cara pesan di Larisin?"],
      };
    }
    if (!ctx.activeOrders.length) {
      return {
        reply: `Belum ada pesanan yang sedang berjalan saat ini. Yuk cek porsi surplus di sekitar ${ctx.locationLabel} sebelum warung tutup.`,
        cards: ctx.matchedBatches.slice(0, 2).map(batchCard),
        suggestions: ["Cari makan hemat maks Rp 12.000", "Menu dengan diskon terbesar", "Lihat riwayat pesanan"],
      };
    }
    const lines = ctx.activeOrders.slice(0, 3).map((o) => {
      const code = `${PICKUP_CODE_PREFIX}${o.pickup_code}`;
      return `- ${o.order_number} di ${o.merchant.name}: ${ORDER_STATUS_LABELS[o.status]}, kode ambil ${code}, batas ${formatClockId(o.pickup_deadline_at)} WIB.`;
    });
    return {
      reply: `Kamu punya ${ctx.activeOrders.length} pesanan aktif:\n${lines.join("\n")}\nKetuk kartu di bawah untuk membuka QR pengambilan atau chat dengan warung.`,
      cards: ctx.activeOrders.slice(0, 3).map(orderCard),
      suggestions: ["Cari menu lain di sekitar sini", "Lihat dampak pangan saya"],
    };
  }

  if (parsed.intent === "MY_IMPACT") {
    if (!ctx.isLoggedIn || !ctx.impact) {
      return {
        reply: `Secara keseluruhan, komunitas Larisin sudah menyelamatkan ${formatKg(ctx.globalStats.total_food_saved_grams)} pangan dan mencegah ${formatKg(ctx.globalStats.total_co2_avoided_grams)} CO2e dari ${ctx.globalStats.total_orders_completed} pesanan selesai. Masuk ke akunmu untuk melacak dampak pribadimu.`,
        cards: [{ kind: "link", title: "Lihat halaman dampak", subtitle: "Masuk untuk lihat lencana & penghematanmu", href: "/impact" }],
        suggestions: ["Cari makan hemat maks Rp 12.000", "Masuk ke akun"],
      };
    }
    const badge = BADGE_LABELS[ctx.impact.badge_tier] ?? ctx.impact.badge_tier;
    const nextNote = ctx.impact.next_badge
      ? ` Progres menuju ${BADGE_LABELS[ctx.impact.next_badge.tier] ?? ctx.impact.next_badge.tier}: ${ctx.impact.next_badge.progress_pct}%.`
      : " Kamu sudah mencapai level tertinggi.";
    return {
      reply:
        `Dari ${ctx.impact.completed_orders} pesanan selesai, kamu sudah menghemat ${formatIdr(ctx.impact.total_money_saved_idr)}, menyelamatkan ${formatKg(ctx.impact.total_food_saved_grams)} pangan, dan mencegah ${formatKg(ctx.impact.total_co2_avoided_grams)} CO2e (setara ${ctx.impact.tree_equivalent} tahun serapan pohon). Levelmu saat ini: ${badge}.${nextNote}`,
      cards: [{ kind: "link", title: `Level ${badge}`, subtitle: `${ctx.impact.loyalty_points} poin · Buka ringkasan dampak`, href: "/impact" }],
      suggestions: ["Cari makan hemat maks Rp 12.000", "Cek pesanan aktif saya"],
    };
  }

  if (parsed.intent === "HOW_IT_WORKS") {
    return {
      reply:
        "Di Larisin, warung memasang menu surplus menjelang jam tutup (sekitar 20.00 sampai 23.00 WIB) dengan harga pemulihan yang turun bertahap. Kamu bisa:\n" +
        "1. Pilih menu di Beranda atau Peta, lalu cek isi porsi dan lauk yang masih tersedia.\n" +
        "2. Kunci porsi dengan bayar QRIS/e-wallet atau pilih Bayar Tunai di Warung (ditahan 30 menit, tanpa biaya layanan).\n" +
        "3. Pilih Ambil Sendiri di warung dengan tiket QR/kode SJ-XXXX, atau gunakan opsi pengantaran pada warung yang menyediakannya.",
      cards: [
        { kind: "link", title: "Jelajahi menu sekitar", subtitle: `Lihat stok live di ${ctx.locationLabel}`, href: "/discover" },
        { kind: "link", title: "Buka peta surplus", subtitle: "Pantau warung dan diskon di sekitar", href: "/map" },
      ],
      suggestions: ["Cari makan hemat maks Rp 12.000", "Menu terdekat di bawah 500 m"],
    };
  }

  // FIND_FOOD or GENERAL_HELP
  if (ctx.matchedBatches.length > 0) {
    const filterNotes: string[] = [];
    if (parsed.maxPriceIdr !== null) filterNotes.push(`maks ${formatIdr(parsed.maxPriceIdr)}`);
    if (parsed.maxDistanceM !== null) filterNotes.push(`radius ${formatDistance(parsed.maxDistanceM)}`);
    if (parsed.searchQuery) filterNotes.push(`kata kunci "${parsed.searchQuery}"`);
    const scopeText = filterNotes.length ? ` (${filterNotes.join(", ")})` : "";
    return {
      reply: `Ini rekomendasi porsi surplus di sekitar ${ctx.locationLabel}${scopeText}:\n${formatBatchListLines(ctx.matchedBatches)}\nKetuk salah satu menu di bawah untuk langsung melihat lauk dan mengunci porsi.`,
      cards: ctx.matchedBatches.slice(0, 4).map(batchCard),
      suggestions: ["Menu dengan diskon terbesar", "Cari makan di bawah Rp 12.000", "Cek pesanan aktif saya"],
    };
  }

  if (ctx.fallbackBatches.length > 0) {
    return {
      reply: `Belum ada menu yang persis cocok dengan filtermu di sekitar ${ctx.locationLabel}. Sebagai alternatif, ini porsi surplus terdekat yang masih tersedia dalam jangkauan lebih luas:\n${formatBatchListLines(ctx.fallbackBatches)}`,
      cards: ctx.fallbackBatches.slice(0, 3).map(batchCard),
      suggestions: ["Tampilkan semua menu sekitar", "Menu dengan diskon terbesar", "Buka peta surplus"],
    };
  }

  return {
    reply: `Saat ini belum ada porsi surplus yang sedang buka di sekitar ${ctx.locationLabel}. Kamu bisa perluas radius di Peta atau aktifkan Notifikasi Jam Lapar agar dikabari saat warung terdekat mulai diskon malam.`,
    cards: [{ kind: "link", title: "Buka Peta Surplus", subtitle: "Cek warung di seluruh area", href: "/map" }],
    suggestions: ["Bagaimana cara kerja Notifikasi Jam Lapar?", "Cek pesanan aktif saya"],
  };
}

function respondMerchant(parsed: ParsedAssistantIntent, ctx: MerchantAssistantContext): LocalAssistantOutput {
  const { dashboard, insights, analytics7d, repeatCandidates, wallet, reviews, simulatedQuote } = ctx;
  const warungName = dashboard.merchant.merchant_name;

  if (parsed.intent === "GREETING") {
    const p = dashboard.ai_prediction;
    const predText = p
      ? ` Prediksi model ${p.model_version} malam ini: sekitar ${Math.round(p.predicted_surplus_portions)} porsi berpotensi tersisa.`
      : "";
    return {
      reply: `Halo! Saya Asisten Larisin untuk ${warungName}.${predText} Saya bisa bantu cek prediksi surplus, simulasi saran harga, penjualan hari ini, saldo, dan ulasan pembeli.`,
      cards: [
        { kind: "link", title: "Pasang porsi surplus", subtitle: "Publikasikan menu malam ini dalam < 1 menit", href: "/merchant/surplus/new" },
      ],
      suggestions: MERCHANT_DEFAULT_SUGGESTIONS,
    };
  }

  if (parsed.intent === "PRICE_SIMULATION" && simulatedQuote) {
    const q = simulatedQuote.quote;
    const pctProb = Math.round(q.sellout_probability * 100);
    const lastStep = q.escalation_schedule[q.escalation_schedule.length - 1];
    const escalationNote =
      lastStep && lastStep.discount_pct > q.recommended_discount_pct
        ? ` Jika auto-diskon aktif, harga bisa turun bertahap hingga diskon ${lastStep.discount_pct}% (${formatIdr(lastStep.selling_price_idr)}) menjelang tutup.`
        : "";
    return {
      reply:
        `Simulasi untuk ${simulatedQuote.menuName} (${simulatedQuote.stock} porsi, ${q.minutes_to_close} menit sebelum tutup):\n` +
        `- Saran harga awal: ${formatIdr(q.recommended_selling_price_idr)} (diskon ${q.recommended_discount_pct}% dari ${formatIdr(q.original_price_idr)}).\n` +
        `- Peluang habis terjual: ${pctProb}% dengan ${q.active_users_in_radius} pengguna aktif dalam 2 km.${escalationNote}\n` +
        `${q.floor_applied ? `Harga ditahan di batas minimum ${formatIdr(q.min_recovery_price_idr)} agar tidak di bawah modal.` : `Harga minimum tetap aman di ${formatIdr(q.min_recovery_price_idr)}.`}`,
      cards: [
        {
          kind: "quote",
          title: `Simulasi: ${simulatedQuote.menuName}`,
          subtitle: `${simulatedQuote.stock} porsi · ${q.active_users_in_radius} pengguna aktif di 2 km`,
          recommended_price_idr: q.recommended_selling_price_idr,
          discount_pct: q.recommended_discount_pct,
          sellout_pct: pctProb,
          href: `/merchant/surplus/new?menu=${q.menu_id}`,
        },
      ],
      suggestions: ["Prediksi surplus malam ini", "Ringkasan penjualan hari ini", "Menu kemarin yang bisa dipasang lagi"],
    };
  }

  if (parsed.intent === "PREDICTION_INSIGHT") {
    const p = dashboard.ai_prediction;
    if (!p || ctx.as === "CASHIER") {
      return {
        reply:
          ctx.as === "CASHIER"
            ? "Ringkasan prediksi dan analitik hanya tersedia untuk pemilik warung. Sebagai kasir, kamu bisa memantau antrean pesanan dan memindai QR pengambilan."
            : "Belum cukup histori penjualan untuk menghitung perkiraan surplus malam ini. Pasang porsi surplus seperti biasa agar model LightGBM bisa mempelajari polanya.",
        cards: [{ kind: "link", title: "Buka halaman pesanan", subtitle: "Pantau antrean dan scan kode SJ", href: "/merchant/orders" }],
        suggestions: ["Ringkasan penjualan hari ini"],
      };
    }
    const topMenus = p.per_menu
      .filter((m) => m.predicted_surplus_portions >= 0.5)
      .slice(0, 3)
      .map((m) => `${m.menu_name} (~${Math.round(m.predicted_surplus_portions)} porsi)`)
      .join(", ");
    const rainNote =
      p.rain_forecast_mm !== null
        ? ` Prakiraan hujan malam (17.00-23.00 WIB): ${p.rain_forecast_mm < 0.5 ? "tidak hujan" : `${p.rain_forecast_mm} mm`}.`
        : "";
    const advisoryNote = insights?.advisories?.length ? `\nSaran utama:\n- ${insights.advisories[0]}` : "";
    const selloutPct = Math.round(p.sellout_probability_at_50pct * 100);
    const portions = Math.round(p.predicted_surplus_portions);
    return {
      reply:
        `Perkiraan untuk ${warungName} malam ini (${p.target_date}, model ${p.model_version}): sekitar ${portions} porsi berpotensi tersisa sekitar pukul ${p.peak_hour.replace(":", ".")} WIB (keyakinan ${Math.round(p.confidence_score * 100)}%, peluang habis di diskon 50%: ${selloutPct}%).${rainNote}` +
        `${topMenus ? `\nMenu dengan potensi sisa tertinggi: ${topMenus}.` : ""}${advisoryNote}`,
      cards: [
        {
          kind: "prediction",
          title: `Perkiraan ${warungName} malam ini`,
          subtitle: `Puncak pukul ${p.peak_hour.replace(":", ".")} WIB · Keyakinan ${Math.round(p.confidence_score * 100)}%`,
          portions,
          sellout_pct: selloutPct,
          model_version: p.model_version,
          href: "/merchant/analytics",
        },
        {
          kind: "link",
          title: "Pasang porsi sekarang",
          subtitle: "Lihat saran harga dan kurva diskon otomatis",
          href: "/merchant/surplus/new",
        },
      ],
      suggestions: ["Simulasi saran harga 10 porsi", "Ringkasan penjualan hari ini", "Menu kemarin yang bisa dipasang lagi"],
    };
  }

  if (parsed.intent === "REPEAT_YESTERDAY") {
    if (!repeatCandidates.length) {
      return {
        reply: "Saat ini tidak ada menu kemarin yang bisa dipasang ulang (kemungkinan sudah tayang hari ini atau jam tutupnya terlalu dekat).",
        cards: [{ kind: "link", title: "Pasang porsi manual", subtitle: "Pilih menu dan jumlah porsi malam ini", href: "/merchant/surplus/new" }],
        suggestions: ["Prediksi surplus malam ini", "Ringkasan penjualan hari ini"],
      };
    }
    const list = repeatCandidates
      .slice(0, 4)
      .map((c) => `- ${c.menu_name}: ${c.initial_stock} porsi (tutup pukul ${formatClockId(c.pickup_end_time)} WIB)`)
      .join("\n");
    return {
      reply: `Ada ${repeatCandidates.length} menu dari kemarin yang siap dipasang lagi hari ini:\n${list}\nKamu bisa memasang semuanya dalam satu ketukan dari kartu "Pasang lagi menu kemarin" di Dasbor.`,
      cards: [{ kind: "link", title: "Buka Dasbor Warung", subtitle: "Pasang ulang menu kemarin dalam 1 ketukan", href: "/merchant/dashboard" }],
      suggestions: ["Prediksi surplus malam ini", "Simulasi saran harga 8 porsi"],
    };
  }

  if (parsed.intent === "WALLET_REVIEWS" && ctx.as === "OWNER") {
    const balanceLine = wallet
      ? `Saldo dompet saat ini ${formatIdr(wallet.balance_idr)}${wallet.payout_blocked_reason ? ` (${wallet.payout_blocked_reason})` : " (siap dicairkan)"}.`
      : "";
    const reviewLine = reviews
      ? ` Ulasan pembeli: ${reviews.summary.count} ulasan${reviews.summary.rating_avg ? ` dengan rata-rata bintang ${reviews.summary.rating_avg.toFixed(1)}` : ""}${reviews.summary.unreplied > 0 ? `, ada ${reviews.summary.unreplied} ulasan yang belum dibalas` : ""}.`
      : "";
    return {
      reply: `${balanceLine}${reviewLine}`.trim() || "Buka halaman Saldo atau Ulasan untuk melihat rincian terbaru.",
      cards: [
        { kind: "link", title: "Saldo & Pencairan", subtitle: wallet ? `Saldo ${formatIdr(wallet.balance_idr)}` : "Cek riwayat payout", href: "/merchant/saldo" },
        { kind: "link", title: "Ulasan Pembeli", subtitle: "Lihat skor kebersihan & balas ulasan", href: "/merchant/ulasan" },
      ],
      suggestions: ["Ringkasan penjualan hari ini", "Prediksi surplus malam ini"],
    };
  }

  if (parsed.intent === "HOW_IT_WORKS") {
    return {
      reply:
        "Di Larisin, kamu bisa memasang porsi surplus kurang dari 1 menit:\n" +
        "1. Pilih menu dan tandai lauk yang masih ada malam ini.\n" +
        "2. Aturan harga otomatis memulai diskon dari 50% dan bisa naik bertahap hingga 70% menjelang tutup, tanpa pernah melewati harga minimum yang kamu tetapkan.\n" +
        "3. Saat pembeli datang, scan QR atau masukkan 4 digit kode SJ-XXXX di menu Scan agar stok dan saldo tercatat otomatis.",
      cards: [{ kind: "link", title: "Buka Pemindai QR / PIN", subtitle: "Verifikasi pengambilan pembeli", href: "/merchant/orders/scan" }],
      suggestions: ["Prediksi surplus malam ini", "Simulasi saran harga 10 porsi"],
    };
  }

  // DASHBOARD_STATUS or GENERAL_HELP
  const t = dashboard.today;
  const weekNote = analytics7d
    ? ` Dalam 7 hari terakhir, tingkat terjual ${Math.round(analytics7d.sell_through_rate * 100)}% dengan pendapatan dipulihkan ${formatIdr(analytics7d.revenue_recovered_idr)}.`
    : "";
  return {
    reply:
      `Ringkasan ${warungName} hari ini: ${t.portions_sold} dari ${Math.max(t.portions_published, t.portions_sold)} porsi terjual, pendapatan dipulihkan ${formatIdr(t.revenue_idr)}, ${t.orders_pending_pickup} pesanan menunggu diambil, dan ${formatKg(t.food_saved_grams)} pangan terselamatkan.${weekNote}`,
    cards: [
      { kind: "link", title: "Antrean Pesanan", subtitle: `${t.orders_pending_pickup} pesanan aktif menunggu diambil`, href: "/merchant/orders" },
      { kind: "link", title: "Pasang Porsi Surplus", subtitle: `${dashboard.active_batches.length} batch sedang tayang`, href: "/merchant/surplus/new" },
    ],
    suggestions: MERCHANT_DEFAULT_SUGGESTIONS,
  };
}

export function buildLocalAssistantResponse(
  parsed: ParsedAssistantIntent,
  ctx: AssistantRetrievedContext,
): LocalAssistantOutput {
  if (ctx.mode === "customer") return respondCustomer(parsed, ctx);
  return respondMerchant(parsed, ctx);
}
