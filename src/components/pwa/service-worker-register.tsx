"use client";

/**
 * Registers /sw.js (production, or NEXT_PUBLIC_ENABLE_SW=true) and checks for
 * updates when the tab regains focus without showing an intrusive popup.
 */
import { useEffect } from "react";
import { isServiceWorkerAutoEnabled, isServiceWorkerSupported, registerServiceWorker } from "@/lib/pwa/sw";

export function ServiceWorkerRegister() {
  useEffect(() => {
    if (!isServiceWorkerSupported() || !isServiceWorkerAutoEnabled()) return;
    let cancelled = false;
    let onVisible: (() => void) | null = null;

    void registerServiceWorker().then((reg) => {
      if (!reg || cancelled) return;
      onVisible = () => {
        if (document.visibilityState === "visible") void reg.update().catch(() => undefined);
      };
      document.addEventListener("visibilitychange", onVisible);
    });

    return () => {
      cancelled = true;
      if (onVisible) document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  return null;
}
