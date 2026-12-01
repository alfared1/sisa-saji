import type { Metadata } from "next";
import { WelcomeView } from "./welcome-view";

export const metadata: Metadata = {
  title: "Selamat Datang",
  description:
    "Temukan porsi berlebih dari restoran, kafe, toko roti, dan warung di sekitarmu. Pesan dengan harga hemat dan ambil sendiri di lokasi mitra.",
};

export default function WelcomePage() {
  return <WelcomeView />;
}
