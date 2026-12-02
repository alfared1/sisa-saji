import { describe, expect, it } from "vitest";
import { getAssistantLlmConfig } from "@/lib/env";
import { extractMaxDistanceM, extractMaxPriceIdr, parseAssistantIntent } from "@/server/services/assistant/intent";

describe("assistant intent & entity extraction", () => {
  it("extracts Indonesian price ceilings and ceban keyword", () => {
    expect(extractMaxPriceIdr("cari makan ceban")).toBe(12_000);
    expect(extractMaxPriceIdr("makanan di bawah 15rb")).toBe(15_000);
    expect(extractMaxPriceIdr("budget rp 10.000 dong")).toBe(10_000);
    expect(extractMaxPriceIdr("yang paling murah")).toBe(12_000);
  });

  it("extracts distances in meters and kilometers", () => {
    expect(extractMaxDistanceM("dekat di bawah 500 m")).toBe(500);
    expect(extractMaxDistanceM("radius 1.5 km")).toBe(1500);
    expect(extractMaxDistanceM("bisa jalan kaki")).toBe(500);
  });

  it("classifies customer food discovery, orders, impact and how-to intents", () => {
    const food = parseAssistantIntent("cari makanan vegan di bawah 15rb radius 1 km", "customer");
    expect(food.intent).toBe("FIND_FOOD");
    expect(food.category).toBe("MAKANAN_VEGAN");
    expect(food.maxPriceIdr).toBe(15_000);
    expect(food.maxDistanceM).toBe(1000);

    const dish = parseAssistantIntent("ada ayam geprek dekat sini?", "customer");
    expect(dish.intent).toBe("FIND_FOOD");
    expect(dish.searchQuery).toContain("ayam");
    expect(dish.sort).toBe("distance");

    expect(parseAssistantIntent("cek pesanan aktif saya", "customer").intent).toBe("MY_ORDERS");
    expect(parseAssistantIntent("berapa dampak pangan saya?", "customer").intent).toBe("MY_IMPACT");
    expect(parseAssistantIntent("bagaimana cara bayar di warung?", "customer").intent).toBe("HOW_IT_WORKS");
    expect(parseAssistantIntent("halo asisten", "customer").intent).toBe("GREETING");
  });

  it("classifies merchant prediction, price simulation, dashboard and repeat intents", () => {
    expect(parseAssistantIntent("prediksi surplus malam ini", "merchant").intent).toBe("PREDICTION_INSIGHT");

    const sim = parseAssistantIntent("simulasi saran harga 10 porsi tutup 2 jam lagi", "merchant");
    expect(sim.intent).toBe("PRICE_SIMULATION");
    expect(sim.simulatedStock).toBe(10);
    expect(sim.simulatedClosingMinutes).toBe(120);

    expect(parseAssistantIntent("ringkasan omzet hari ini", "merchant").intent).toBe("DASHBOARD_STATUS");
    expect(parseAssistantIntent("menu kemarin yang bisa dipasang lagi", "merchant").intent).toBe("REPEAT_YESTERDAY");
    expect(parseAssistantIntent("cek saldo dan ulasan pembeli", "merchant").intent).toBe("WALLET_REVIEWS");
  });

  it("normalizes AI_MODEL and falls back safely if a prefix or key is pasted into AI_MODEL", () => {
    const prevKey = process.env.GEMINI_API_KEY;
    const prevModel = process.env.AI_MODEL;
    try {
      process.env.GEMINI_API_KEY = "AQ.test-key";
      process.env.AI_MODEL = "models/gemini-3.5-flash-lite";
      expect(getAssistantLlmConfig()).toEqual({
        provider: "gemini",
        apiKey: "AQ.test-key",
        model: "gemini-3.5-flash-lite",
      });

      process.env.AI_MODEL = "AQ.fake-key-for-unit-test";
      expect(getAssistantLlmConfig()?.model).toBe("gemini-3.5-flash-lite");
    } finally {
      if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = prevKey;
      if (prevModel === undefined) delete process.env.AI_MODEL;
      else process.env.AI_MODEL = prevModel;
    }
  });
});
