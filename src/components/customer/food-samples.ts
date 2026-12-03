/**
 * Crisp studio sample food photos (public/food-samples/) matched to each menu name
 * and category when a warung has not uploaded a live batch or menu photo yet.
 */
import type { MenuCategory } from "@/lib/contracts";

export const SAMPLE_FOOD_BY_CATEGORY: Record<MenuCategory, string> = {
  MAKANAN_BERAT: "/food-samples/nasi-rames.jpg",
  MAKANAN_RINGAN: "/food-samples/seblak-gorengan.jpg",
  MAKANAN_VEGAN: "/food-samples/gado-gado.jpg",
  MINUMAN: "/food-samples/minuman-segar.jpg",
  ROTI_PASTRY: "/food-samples/roti-pastry.jpg",
  BAHAN_MAKANAN: "/food-samples/bahan-segar.jpg",
  MYSTERY_BAG: "/food-samples/nasi-rames.jpg",
};

const KEYWORD_RULES: ReadonlyArray<{ terms: readonly string[]; src: string }> = [
  {
    terms: ["nasi goreng", "magelangan", "mi goreng", "mie goreng", "kwetiau goreng"],
    src: "/food-samples/nasi-goreng.jpg",
  },
  {
    terms: ["geprek", "ayam penyet", "ayam pop", "ayam kremes", "sego sambel ayam"],
    src: "/food-samples/ayam-geprek.jpg",
  },
  {
    terms: ["pepes ikan", "ikan mas", "ikan asin", "lele", "bandeng", "iwak pe", "ikan bakar", "ikan kuah", "ikan nila", "papeda", "cakalang"],
    src: "/food-samples/pepes-ikan.jpg",
  },
  {
    terms: ["soto", "laksa", "rawon", "coto", "pallubasa", "sop konro", "timlo", "tengkleng", "bubur pedas", "tinutuan", "tekwan"],
    src: "/food-samples/soto-kuah.jpg",
  },
  {
    terms: ["mie ayam", "bakso", "bakmi", "cwie mie", "mie gomak", "mie celor", "cuanki", "toge goreng"],
    src: "/food-samples/mie-bakso.jpg",
  },
  {
    terms: ["sate", "angkringan", "nasi kucing"],
    src: "/food-samples/sate-angkringan.jpg",
  },
  {
    terms: [
      "seblak",
      "cireng",
      "batagor",
      "gorengan",
      "surabi",
      "serabi",
      "lumpia",
      "pempek",
      "otak-otak",
      "cungkring",
      "gimbal udang",
      "pisang goreng",
      "pisang epe",
      "tahu tek",
      "tahu gimbal",
      "lontong balap",
      "doclang",
    ],
    src: "/food-samples/seblak-gorengan.jpg",
  },
  {
    terms: ["gado-gado", "gado gado", "karedok", "ketoprak", "pecel", "urab", "asinan", "choi pan", "pepes jamur", "pepes tahu", "tutug oncom", "tipat cantok", "keladi"],
    src: "/food-samples/gado-gado.jpg",
  },
  {
    terms: ["roti", "croissant", "pastry", "bolu", "kue", "molen", "bika ambon", "pie susu", "lapis talas"],
    src: "/food-samples/roti-pastry.jpg",
  },
  {
    terms: ["paket sayur", "mentah", "lalapan segar", "kantong", "buah lokal", "bumbu rica"],
    src: "/food-samples/bahan-segar.jpg",
  },
  {
    terms: ["nasi timbel", "nasi rames", "nasi liwet", "nasi uduk", "nasi box", "nasi kapau", "nasi gudeg", "nasi rendang", "nasi campur", "nasi kuning", "nasi telur", "nasi sarden", "nasi penyet", "nasi jinggo", "nasi ayam", "warteg", "orem-orem", "selat solo"],
    src: "/food-samples/nasi-rames.jpg",
  },
  {
    terms: ["cincau", "wedang", "bandrek", "angsle", "teh talua", "kawa daun", "kopi", "jus", "es teh"],
    src: "/food-samples/minuman-segar.jpg",
  },
];

/** Picks the closest matching crisp sample food photo from menu/warung name and category. */
export function resolveSampleFoodPhoto(label: string | null | undefined, category: MenuCategory): string {
  const norm = (label ?? "").toLowerCase().trim();
  if (norm) {
    for (const rule of KEYWORD_RULES) {
      if (rule.terms.some((t) => norm.includes(t))) {
        return rule.src;
      }
    }
  }
  return SAMPLE_FOOD_BY_CATEGORY[category];
}
