"use client";

/**
 * "/" — role/visitor router:
 *  merchant session → /merchant/dashboard · cashier → /merchant/orders · returning visitor or logged-in
 *  customer → /discover · first-time guest → /tour (product walkthrough) ·
 *  guest who already finished or skipped the tour → /welcome
 *  offline with a saved pickup ticket → /offline (shows the ticket at once)
 */
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { LogoMark } from "@/components/common/logo";
import { useSession } from "@/hooks/use-session";
import { hasSeenTour, hasVisited } from "@/lib/pwa/visitor";
import { useTicketsStore } from "@/stores/tickets";

export default function RootRedirectPage() {
  const router = useRouter();
  const { user, isLoading, isError } = useSession();

  useEffect(() => {
    // At the warung without signal: go straight to the saved ticket.
    const offline = typeof navigator !== "undefined" && navigator.onLine === false;
    if (offline && Object.keys(useTicketsStore.getState().tickets).length > 0) {
      router.replace("/offline");
      return;
    }
    if (isLoading) return;
    if (!isError && user && (user.role === "MERCHANT" || user.merchant_id)) {
      router.replace("/merchant/dashboard");
    } else if (!isError && user?.cashier_of) {
      router.replace("/merchant/orders");
    } else if (user || hasVisited()) {
      router.replace("/discover");
    } else {
      router.replace(hasSeenTour() ? "/welcome" : "/tour");
    }
  }, [isLoading, isError, user, router]);

  return (
    <main className="grid min-h-dvh place-items-center bg-background" role="status" aria-label="Membuka Larisin">
      <div className="relative">
        <LogoMark className="launch-mark size-20" title="" loading="eager" />
        <div className="absolute inset-x-1/2 top-full mt-4 flex w-max -translate-x-1/2 flex-col items-center">
          <span className="launch-name text-2xl font-extrabold tracking-tight text-primary">Larisin</span>
          <span className="launch-status mt-2 text-sm text-muted-foreground">Menyiapkan aplikasi…</span>
        </div>
      </div>
    </main>
  );
}
