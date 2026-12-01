import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { AppProviders } from "@/components/providers/app-providers";
import { THEME_COLORS, themeColorBootScript } from "@/lib/theme";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  display: "swap",
  weight: ["400", "500", "600", "700", "800"],
});

const TITLE = "Larisin | Makanan enak di sekitarmu";
const DESCRIPTION =
  "Temukan porsi berlebih dari restoran, kafe, toko roti, dan warung di sekitarmu. Pesan dengan harga hemat dan ambil sendiri di lokasi mitra.";

export const metadata: Metadata = {
  title: {
    default: TITLE,
    template: "%s · Larisin",
  },
  description: DESCRIPTION,
  applicationName: "Larisin",
  keywords: [
    "makan murah Bogor",
    "makan malam hemat",
    "diskon makanan",
    "warung",
    "makan malam murah",
    "food waste",
    "makanan surplus",
    "PWA",
  ],
  appleWebApp: {
    capable: true,
    title: "Larisin",
    statusBarStyle: "default",
  },
  formatDetection: { telephone: false },
  openGraph: {
    type: "website",
    locale: "id_ID",
    siteName: "Larisin",
    title: TITLE,
    description: DESCRIPTION,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // Right for "Sistem" (the default). A manual Terang/Gelap choice repoints both tags:
  // before first paint (themeColorBootScript below) and on every change (ThemeColorSync).
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: THEME_COLORS.light },
    { media: "(prefers-color-scheme: dark)", color: THEME_COLORS.dark },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="id" className={jakarta.variable} suppressHydrationWarning>
      <body className="min-h-dvh">
        {/* Runs before first paint; the theme-color tags are already parsed in <head>. */}
        <script dangerouslySetInnerHTML={{ __html: themeColorBootScript() }} />
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
