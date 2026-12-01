import type { MetadataRoute } from "next";

/** Web App Manifest (/manifest.webmanifest). Icons are served from public/icons. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Larisin | Makanan enak di sekitarmu",
    short_name: "Larisin",
    description:
      "Temukan porsi berlebih dari restoran, kafe, toko roti, dan warung di sekitarmu. Pesan dengan harga hemat dan ambil sendiri di lokasi mitra.",
    lang: "id",
    dir: "ltr",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    theme_color: "#138a47",
    background_color: "#fbf8f3",
    categories: ["food", "lifestyle", "shopping"],
    icons: [
      { src: "/icons/icon-192.png?v=larisin", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png?v=larisin", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png?v=larisin", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      {
        name: "Cari makanan hemat",
        short_name: "Cari",
        url: "/discover",
        icons: [{ src: "/icons/icon-192.png?v=larisin", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "Peta surplus",
        short_name: "Peta",
        url: "/map",
        icons: [{ src: "/icons/icon-192.png?v=larisin", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "Pesanan saya",
        short_name: "Pesanan",
        url: "/orders",
        icons: [{ src: "/icons/icon-192.png?v=larisin", sizes: "192x192", type: "image/png" }],
      },
    ],
  };
}
