import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MENU_CATEGORIES } from "@/lib/contracts";
import { resolveSampleFoodPhoto, SAMPLE_FOOD_BY_CATEGORY } from "@/components/customer/food-samples";

const PUBLIC_DIR = path.resolve(__dirname, "../../public");

describe("menu sample food photos", () => {
  it("provides an existing image file for every category fallback", () => {
    for (const cat of MENU_CATEGORIES) {
      const rel = SAMPLE_FOOD_BY_CATEGORY[cat];
      expect(rel).toMatch(/^\/food-samples\/.+\.jpg$/);
      expect(existsSync(path.join(PUBLIC_DIR, rel.slice(1)))).toBe(true);
    }
  });

  it("matches specific dishes to their corresponding sample photos", () => {
    const cases: Array<[string, Parameters<typeof resolveSampleFoodPhoto>[1], string]> = [
      ["Nasi Goreng Magelangan", "MAKANAN_BERAT", "/food-samples/nasi-goreng.jpg"],
      ["Ayam Geprek + Nasi + Es Teh", "MAKANAN_BERAT", "/food-samples/ayam-geprek.jpg"],
      ["Nasi Rames Komplit", "MAKANAN_BERAT", "/food-samples/nasi-rames.jpg"],
      ["Nasi Pepes Ikan Mas + Tumis Kangkung", "MAKANAN_BERAT", "/food-samples/pepes-ikan.jpg"],
      ["Soto Kuning Daging + Nasi", "MAKANAN_BERAT", "/food-samples/soto-kuah.jpg"],
      ["Mie Ayam Bakso + Es Teh", "MAKANAN_BERAT", "/food-samples/mie-bakso.jpg"],
      ["Paket Angkringan Pilih Sate", "MAKANAN_BERAT", "/food-samples/sate-angkringan.jpg"],
      ["Seblak Ceker + Nasi", "MAKANAN_RINGAN", "/food-samples/seblak-gorengan.jpg"],
      ["Gado-Gado Lontong Vegan", "MAKANAN_VEGAN", "/food-samples/gado-gado.jpg"],
      ["Roti Bakar Cokelat Keju + Teh Manis", "ROTI_PASTRY", "/food-samples/roti-pastry.jpg"],
      ["Es Cincau Hijau Santan (2 gelas)", "MINUMAN", "/food-samples/minuman-segar.jpg"],
      ["Paket Sayur Asem Mentah (2 kg)", "BAHAN_MAKANAN", "/food-samples/bahan-segar.jpg"],
    ];
    for (const [name, cat, expected] of cases) {
      const resolved = resolveSampleFoodPhoto(name, cat);
      expect(resolved).toBe(expected);
      expect(existsSync(path.join(PUBLIC_DIR, resolved.slice(1)))).toBe(true);
    }
  });
});
