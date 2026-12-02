import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { users } from "@/db/schema";
import { CAMPUSES } from "@/lib/constants";
import type { SessionUser } from "@/lib/contracts";
import { runAssistantChat } from "@/server/services/assistant";
import { sessionUserView } from "@/server/services/auth/session-user";
import { reseed, testDb } from "../helpers/db";

const { db, close } = testDb();
let buyer: SessionUser;
let merchantUser: SessionUser;
const prevEnv = {
  GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  OPENAI_API_KEY: process.env.OPENAI_API_KEY,
};

beforeAll(async () => {
  delete process.env.GEMINI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  await reseed(db);
  const [bRow] = await db.select({ id: users.id }).from(users).where(eq(users.email, "demo.pembeli@sisasaji.test")).limit(1);
  const [mRow] = await db.select({ id: users.id }).from(users).where(eq(users.email, "demo.mitra@sisasaji.test")).limit(1);
  buyer = (await sessionUserView(db, bRow.id))!;
  merchantUser = (await sessionUserView(db, mRow.id))!;
});
afterAll(async () => {
  if (prevEnv.GEMINI_API_KEY !== undefined) process.env.GEMINI_API_KEY = prevEnv.GEMINI_API_KEY;
  if (prevEnv.OPENAI_API_KEY !== undefined) process.env.OPENAI_API_KEY = prevEnv.OPENAI_API_KEY;
  await close();
});

describe("Larisin Virtual Assistant (DB + prediction grounding)", () => {
  it("finds cheap nearby surplus batches for a guest customer using PostGIS", async () => {
    const res = await runAssistantChat(db, {
      message: "cari makan hemat maks Rp 12.000",
      mode: "customer",
      history: [],
      user: null,
      context: { lat: CAMPUSES[0].lat, lng: CAMPUSES[0].lng, radius_m: 2000, location_label: CAMPUSES[0].name },
    });
    expect(res.engine).toBe("local-rag");
    expect(res.reply.length).toBeGreaterThan(20);
    expect(res.reply).not.toContain("\u2014");
    const batchCards = res.cards.filter((c) => c.kind === "batch");
    expect(batchCards.length).toBeGreaterThan(0);
    for (const c of batchCards) {
      expect(c.price_idr).toBeLessThanOrEqual(12_000);
      expect(c.href).toMatch(/^\/warung\//);
    }
  });

  it("reports active orders (with SJ code) and impact for a logged-in customer", async () => {
    const ordersRes = await runAssistantChat(db, {
      message: "cek pesanan aktif saya",
      mode: "customer",
      history: [],
      user: buyer,
      context: { lat: CAMPUSES[0].lat, lng: CAMPUSES[0].lng, radius_m: 2000, location_label: CAMPUSES[0].name },
    });
    const orderCards = ordersRes.cards.filter((c) => c.kind === "order");
    expect(orderCards.length).toBeGreaterThan(0);
    expect(orderCards.some((c) => Boolean(c.pickup_code?.startsWith("SJ-")))).toBe(true);

    const impactRes = await runAssistantChat(db, {
      message: "lihat dampak pangan saya",
      mode: "customer",
      history: [],
      user: buyer,
    });
    expect(impactRes.reply).toContain("pesanan selesai");
    expect(impactRes.cards.some((c) => c.kind === "link" && c.href === "/impact")).toBe(true);
  });

  it("returns tonight's surplus prediction and live quote simulation for a merchant", async () => {
    const predRes = await runAssistantChat(db, {
      message: "prediksi surplus malam ini",
      mode: "merchant",
      history: [],
      user: merchantUser,
      merchantAccess: { merchantId: merchantUser.merchant_id!, as: "OWNER" },
    });
    expect(predRes.cards.some((c) => c.kind === "prediction")).toBe(true);
    expect(predRes.reply).toContain(merchantUser.merchant_slug ? "porsi" : "porsi");

    const simRes = await runAssistantChat(db, {
      message: "simulasi saran harga 8 porsi",
      mode: "merchant",
      history: [],
      user: merchantUser,
      merchantAccess: { merchantId: merchantUser.merchant_id!, as: "OWNER" },
    });
    const quoteCard = simRes.cards.find((c) => c.kind === "quote");
    expect(quoteCard).toBeDefined();
    expect(quoteCard!.recommended_price_idr).toBeGreaterThan(0);
    expect(quoteCard!.sellout_pct).toBeGreaterThanOrEqual(2);
    expect(quoteCard!.sellout_pct).toBeLessThanOrEqual(98);
  });
});
