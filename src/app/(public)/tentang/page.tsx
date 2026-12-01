import type { Metadata } from "next";
import { AboutView } from "./about-view";

export const metadata: Metadata = {
  title: "Tentang Larisin",
  description:
    "Kenali cara Larisin mempertemukan mitra kuliner yang memiliki porsi berlebih dengan pembeli di sekitarnya, serta cara dampaknya dihitung.",
};

export default function AboutPage() {
  return <AboutView />;
}
