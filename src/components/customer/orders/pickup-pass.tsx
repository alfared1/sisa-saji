"use client";

/**
 * Active ticket (PAID / READY_FOR_PICKUP): PickupDeadlineBanner, DigitalPickupPass
 * (big QR + SJ-XXXX + live "anti-screenshot" band), merchant card with
 * directions / WhatsApp, items, offline-saved chip.
 */
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  AlarmClockIcon,
  BikeIcon,
  CalendarClockIcon,
  CheckCircle2Icon,
  CloudOffIcon,
  MapPinIcon,
  PhoneIcon,
  ReceiptTextIcon,
  ShieldCheckIcon,
  StoreIcon,
} from "lucide-react";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { QrCodeView } from "@/components/common/qr-code-view";
import { Button } from "@/components/ui/button";
import { ApiClientError, api } from "@/lib/api/client";
import { useCountdown } from "@/hooks/use-countdown";
import { useNow } from "@/hooks/use-now";
import {
  CASH_HOLD_URGENT_MINUTES,
  PAY_AT_WARUNG_NO_SHOW_LIMIT,
  PAY_AT_WARUNG_NO_SHOW_WINDOW_DAYS,
} from "@/lib/constants";
import type { OrderDetail, OrderResponse } from "@/lib/contracts";
import { formatClockId, formatIdr, wibTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { payAtWarungAudience } from "../lib/order-status";
import { CancelRequestCard, canRequestCancel } from "./cancel-request-card";
import { customerKeys } from "../lib/queries";
import { DirectionsAndWhatsAppButtons, OrderItemsCard, pickupCodeLabel } from "./order-bits";
import { OrderSteps } from "./order-steps";

/**
 * "Bayar di warung" ticket (any warung): the customer pays the warung at pickup (cash or the
 * warung's own QRIS), so the amount is shown up front and the ticket stays cancellable until
 * then. The copy depends on the warung (payAtWarungAudience); the no-show warning only
 * applies at pilot warung.
 */
function PayAtWarungCard({ order }: { order: OrderDetail }) {
  const audience = payAtWarungAudience(order.merchant);
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const cancel = useMutation({
    mutationFn: () => api.post<OrderResponse>(`/orders/${order.id}/cancel`),
    onSuccess: (res) => {
      qc.setQueryData(customerKeys.order(order.id), res);
      void qc.invalidateQueries({ queryKey: customerKeys.ordersAll });
      setConfirm(false);
      toast("Pesanan dibatalkan", { description: "Porsinya dikembalikan ke warung." });
    },
    onError: (err) => {
      setConfirm(false);
      toast.error(err instanceof ApiClientError ? err.message : "Gagal membatalkan pesanan.");
    },
  });
  return (
    <section aria-label="Pembayaran di warung" className="rounded-3xl bg-card p-4 shadow-soft ring-1 ring-border">
      <p className="text-sm font-semibold text-muted-foreground">Bayar langsung di warung</p>
      <p className="mt-1 text-2xl font-extrabold tabular-nums">{formatIdr(order.total_customer_paid_idr)}</p>
      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
        {audience === "pilot"
          ? "Tunai atau QRIS milik warung, saat kamu mengambil. Warung ini ikut uji coba Larisin, jadi tanpa biaya layanan."
          : "Tunai atau QRIS milik warung, saat kamu mengambil. Tanpa biaya layanan."}
      </p>
      {audience === "demo" && (
        <p className="mt-2 rounded-xl bg-warning-soft px-3 py-2 text-xs leading-relaxed text-amber-900 dark:text-amber-100">
          Warung ini data demo. Tiket bisa diverifikasi lewat akun demo penjual.
        </p>
      )}
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        Tidak jadi datang? Batalkan saja, supaya porsinya bisa dibeli orang lain.
        {audience === "pilot" &&
          ` Bila ${PAY_AT_WARUNG_NO_SHOW_LIMIT} tiket tidak kamu ambil dalam ${PAY_AT_WARUNG_NO_SHOW_WINDOW_DAYS} hari, untuk sementara kamu tidak bisa memesan di warung uji coba.`}
      </p>
      <Button
        variant="ghost"
        className="mt-2 -ml-2 h-10 rounded-xl px-2 text-sm font-semibold text-urgent hover:bg-urgent-soft hover:text-urgent"
        onClick={() => setConfirm(true)}
      >
        Batalkan pesanan
      </Button>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        destructive
        title="Batalkan pesanan?"
        description="Porsi yang disimpan untukmu dikembalikan ke warung dan bisa dipesan orang lain."
        confirmLabel="Ya, batalkan"
        cancelLabel="Kembali"
        loading={cancel.isPending}
        onConfirm={() => cancel.mutate()}
      />
    </section>
  );
}

const pad2 = (n: number) => String(n).padStart(2, "0");

/**
 * Countdown to the pickup deadline. For a "bayar di warung" ticket that deadline is the end
 * of its short hold (PAY_AT_WARUNG_HOLD_MINUTES): the portions are locked until then and the
 * ticket is cancelled automatically after it, so the banner says so (MM:SS, red in the last
 * CASH_HOLD_URGENT_MINUTES) instead of "call the warung".
 */
export function PickupDeadlineBanner({ deadlineIso, payAtWarung = false }: { deadlineIso: string; payAtWarung?: boolean }) {
  const c = useCountdown(deadlineIso, payAtWarung ? CASH_HOLD_URGENT_MINUTES : undefined);
  const over = c.ready && c.isOver;
  const clock = formatClockId(deadlineIso);
  const title = over
    ? payAtWarung
      ? "Batas waktu tiket sudah lewat"
      : "Batas pengambilan sudah lewat"
    : payAtWarung
      ? "Porsi dikunci untukmu"
      : `Segera ambil pesanan kamu sebelum jam ${clock}`;
  const hint = over
    ? payAtWarung
      ? "Tiket batal otomatis dan porsinya dikembalikan ke warung."
      : "Hubungi warung bila masih dalam perjalanan."
    : payAtWarung
      ? `Batal otomatis pukul ${clock} WIB kalau belum diambil.`
      : "Waktu tersisa";
  const timer = !c.ready
    ? "--:--"
    : payAtWarung || c.hours === 0
      ? `${pad2(c.totalMinutes)}:${pad2(c.seconds)}`
      : `${c.hours}:${pad2(c.minutes)}:${pad2(c.seconds)}`;
  return (
    <section
      className={cn(
        "relative overflow-hidden rounded-3xl p-4 text-white shadow-card",
        over
          ? "bg-muted-foreground dark:bg-stone-600"
          : c.isUrgent
            ? "bg-red-700"
            : "bg-flash",
      )}
      role="status"
    >
      <div className="relative flex items-center gap-3">
        <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-2xl bg-white/20">
          <AlarmClockIcon className={cn("size-5", c.isUrgent && "animate-soft-pulse")} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm leading-snug font-semibold">{title}</p>
          <p className="text-xs text-white/85">{hint}</p>
        </div>
        {!over && (
          <span className="shrink-0 rounded-2xl bg-white/20 px-2.5 py-1.5 text-lg font-extrabold tabular-nums" role="timer">
            {timer}
          </span>
        )}
      </div>
    </section>
  );
}

/**
 * Live "Tiket asli" clock: it ticks every second, so a screenshot (frozen clock) is easy to tell
 * apart from the real ticket.
 */
export function LiveClockPill() {
  const now = useNow(1000);
  const d = now !== null ? new Date(now) : null;
  return (
    <span className="inline-flex items-center gap-2 rounded-full bg-leaf/16 px-3 py-1.5 text-[13px] font-bold text-leaf">
      <ShieldCheckIcon className="size-4" aria-hidden />
      Tiket asli
      <span className="text-[15px] font-extrabold text-on-deep tabular-nums">
        {d ? `${wibTime(d)}:${String(d.getSeconds()).padStart(2, "0")}` : "--:--:--"}
      </span>
      <span className="sr-only">WIB</span>
    </span>
  );
}

/** Woven deep-green ticket: live clock, SJ code, QR, deadline, where to collect. */
export function DigitalPickupPass({ order, savedOffline }: { order: OrderDetail; savedOffline: boolean }) {
  const [big, setBig] = useState(false);
  return (
    <>
      <article
        aria-label={`Tiket ${pickupCodeLabel(order)}`}
        className="ss-anyaman relative overflow-hidden rounded-3xl bg-deep text-on-deep shadow-card"
      >
        <div className="relative flex flex-wrap items-start justify-between gap-2 px-4 pt-4 pb-2">
          <div className="flex flex-col items-start gap-1.5">
            <LiveClockPill />
            <p className="text-xs text-leaf">Jam berdetik: bukti tiket asli, bukan tangkapan layar.</p>
          </div>
          {savedOffline && (
            <span
              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-on-deep/12 px-2 py-1 text-[11px] font-semibold text-on-deep"
              title="Tiket ini tetap bisa dibuka tanpa internet"
            >
              <CloudOffIcon className="size-3.5" aria-hidden /> Tersimpan offline
            </span>
          )}
        </div>

        <div className="px-5 pt-2 pb-5 text-center">
          <p className="text-[13px] font-semibold text-leaf">Kode pengambilan</p>
          <p
            className="mt-0.5 text-5xl font-extrabold tracking-[0.1em] tabular-nums min-[380px]:text-[3.2rem]"
            aria-label={`Kode pengambilan ${pickupCodeLabel(order).split("").join(" ")}`}
          >
            {pickupCodeLabel(order)}
          </p>

          {order.pickup_qr_token && (
            <button
              type="button"
              onClick={() => setBig((v) => !v)}
              className="mx-auto mt-4 block rounded-2xl bg-white p-3 outline-none focus-visible:ring-3 focus-visible:ring-leaf"
              aria-label={big ? "Perkecil QR" : "Perbesar QR"}
            >
              <QrCodeView
                value={order.pickup_qr_token}
                size={big ? 300 : 200}
                level="Q"
                label={`QR pengambilan ${order.order_number}`}
              />
            </button>
          )}
          <p className="mt-2 text-[11px] font-semibold text-leaf">Ketuk QR untuk {big ? "perkecil" : "perbesar"}</p>
          <p className="mt-3 text-sm text-balance text-leaf">
            Tunjukkan QR atau sebutkan kode ke kasir sebelum {formatClockId(order.pickup_deadline_at)} WIB.
          </p>
        </div>

        {/* perforation */}
        <div aria-hidden className="relative mx-4 border-t-2 border-dashed border-on-deep/30">
          <span className="absolute -top-2.5 -left-7 size-5 rounded-full bg-background" />
          <span className="absolute -top-2.5 -right-7 size-5 rounded-full bg-background" />
        </div>
        <dl className="space-y-3 px-4 py-4 text-sm">
          <div className="flex items-start gap-2.5">
            <StoreIcon className="mt-0.5 size-4.5 shrink-0 text-leaf" aria-hidden />
            <div className="min-w-0">
              <dt className="text-xs text-leaf">Ambil di</dt>
              <dd className="font-bold">{order.merchant.name}</dd>
              <dd className="mt-0.5 text-xs text-leaf">{order.merchant.address}</dd>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <ReceiptTextIcon className="mt-0.5 size-4.5 shrink-0 text-leaf" aria-hidden />
            <div className="min-w-0">
              <dt className="text-xs text-leaf">Pesanan</dt>
              <dd className="font-bold tabular-nums">{order.order_number}</dd>
            </div>
          </div>
          {order.scheduled_pickup_time && (
            <div className="flex items-start gap-2.5">
              <CalendarClockIcon className="mt-0.5 size-4.5 shrink-0 text-leaf" aria-hidden />
              <div className="min-w-0">
                <dt className="text-xs text-leaf">Rencana ambil</dt>
                <dd className="font-bold">{formatClockId(order.scheduled_pickup_time)} WIB</dd>
              </div>
            </div>
          )}
        </dl>
      </article>
      <DirectionsAndWhatsAppButtons order={order} />
    </>
  );
}

export function PickupTicketView({ order, savedOffline }: { order: OrderDetail; savedOffline: boolean }) {
  const payAtWarung = order.payment_method === "BAYAR_DI_WARUNG" && !order.paid_at;
  const steps = [
    payAtWarung
      ? `Datang ke warung sebelum jam ${formatClockId(order.pickup_deadline_at)}. Porsinya disimpan untukmu sampai jam itu, kecuali stok warung habis.`
      : "Datang ke warung sebelum batas waktu.",
    `Tunjukkan QR atau sebutkan kode ${pickupCodeLabel(order)} ke kasir.`,
    ...(payAtWarung ? [`Bayar ${formatIdr(order.total_customer_paid_idr)} langsung ke warung, tunai atau QRIS warung.`] : []),
    "Warung memverifikasi kode, lalu menyerahkan pesananmu.",
  ];
  return (
    <div className="flex flex-col gap-4 px-4 pt-4 pb-10 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,400px)] lg:items-start lg:gap-6 lg:pt-6">
      {/* lg+: primary column (display:contents on phones keeps the single flex column). */}
      <div className="contents lg:flex lg:flex-col lg:gap-4">
        <OrderSteps at="collect" cash={order.payment_method === "BAYAR_DI_WARUNG"} />
        <PickupDeadlineBanner deadlineIso={order.pickup_deadline_at} payAtWarung={payAtWarung} />
        <DigitalPickupPass order={order} savedOffline={savedOffline} />
        {payAtWarung && <PayAtWarungCard order={order} />}
        {canRequestCancel(order) && <CancelRequestCard order={order} />}
      </div>
      {/* lg+: sticky details column. */}
      <div className="contents lg:sticky lg:top-20 lg:flex lg:flex-col lg:gap-4">
      <section className="rounded-3xl bg-card p-4 shadow-soft ring-1 ring-border">
        <h2 className="text-sm font-semibold">Cara ambil pesanan</h2>
        <ol className="mt-3 space-y-3">
          {steps.map((s, i) => (
            <li key={s} className="flex items-start gap-3 text-sm">
              <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                {i + 1}
              </span>
              <span className="pt-0.5 leading-snug">{s}</span>
            </li>
          ))}
        </ol>
      </section>
      <OrderItemsCard order={order} />
      </div>
    </div>
  );
}

/**
 * Active delivery tracking (PAID / READY_FOR_PICKUP / OUT_FOR_DELIVERY):
 * ShopeeFood / GoFood style status, courier details, destination, and "Pesanan Diterima" button.
 */
export function DeliveryTrackingView({ order }: { order: OrderDetail }) {
  const qc = useQueryClient();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const payAtWarung = order.payment_method === "BAYAR_DI_WARUNG" && !order.paid_at;
  const outForDelivery = order.status === "OUT_FOR_DELIVERY";

  const confirmReceived = useMutation({
    mutationFn: () => api.post<OrderResponse>(`/orders/${order.id}/complete-delivery`),
    onSuccess: (res) => {
      qc.setQueryData(customerKeys.order(order.id), res);
      void qc.invalidateQueries({ queryKey: customerKeys.ordersAll });
      setConfirmOpen(false);
      toast.success("Pesanan selesai! Terima kasih sudah menyelamatkan makanan.");
    },
    onError: (err) => {
      setConfirmOpen(false);
      toast.error(err instanceof ApiClientError ? err.message : "Gagal mengkonfirmasi pesanan.");
    },
  });

  return (
    <div className="flex flex-col gap-4 px-4 pt-4 pb-10 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,400px)] lg:items-start lg:gap-6 lg:pt-6">
      <div className="contents lg:flex lg:flex-col lg:gap-4">
        <OrderSteps
          at={outForDelivery ? "deliver" : "collect"}
          cash={order.payment_method === "BAYAR_DI_WARUNG"}
          delivery
        />

        <section
          aria-label="Status pengantaran"
          className="rounded-3xl bg-card p-5 shadow-soft ring-1 ring-border"
        >
          <div className="flex items-start gap-3">
            <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-primary">
              <BikeIcon className="size-5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-base font-bold">
                {outForDelivery ? "Kurir sedang menuju lokasimu" : "Warung sedang menyiapkan pesanan"}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                {outForDelivery
                  ? "Pesanan sudah diambil oleh kurir dari warung. Mohon siap di titik antar."
                  : "Setelah porsi siap, warung akan memanggil kurir untuk mengantar ke alamatmu."}
              </p>
            </div>
          </div>

          {outForDelivery && order.courier && (
            <div className="mt-4 rounded-2xl bg-muted/50 p-3.5 ring-1 ring-border">
              <p className="text-xs font-semibold text-muted-foreground">Kurir pengantar</p>
              <div className="mt-1.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold">{order.courier.name}</p>
                  {order.courier.vehicle && (
                    <p className="truncate text-xs text-muted-foreground">{order.courier.vehicle}</p>
                  )}
                </div>
                {order.courier.phone && (
                  <Button asChild variant="outline" size="sm" className="h-9 shrink-0 rounded-full px-3 text-xs font-semibold">
                    <a href={`tel:${order.courier.phone}`}>
                      <PhoneIcon className="size-3.5" aria-hidden /> Hubungi
                    </a>
                  </Button>
                )}
              </div>
              {payAtWarung && (
                <p className="mt-2.5 rounded-xl bg-warning-soft px-3 py-2 text-xs font-semibold text-amber-900 dark:text-amber-100">
                  Siapkan tunai {formatIdr(order.total_customer_paid_idr)} untuk dibayar ke kurir saat tiba.
                </p>
              )}
            </div>
          )}

          {outForDelivery && (
            <Button
              className="mt-4 h-12 w-full rounded-xl text-base font-semibold"
              onClick={() => setConfirmOpen(true)}
            >
              <CheckCircle2Icon className="size-5" aria-hidden />
              Pesanan Sudah Diterima
            </Button>
          )}
        </section>

        <section aria-label="Alamat tujuan" className="rounded-3xl bg-card p-4 shadow-soft ring-1 ring-border">
          <div className="flex items-start gap-2.5">
            <MapPinIcon className="mt-0.5 size-4.5 shrink-0 text-primary" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-muted-foreground">Tujuan pengantaran</p>
              <p className="mt-0.5 text-sm font-semibold">{order.delivery_address ?? "-"}</p>
              {order.delivery_notes && (
                <p className="mt-1 text-xs text-muted-foreground">Catatan: {order.delivery_notes}</p>
              )}
            </div>
          </div>
          <div className="mt-3 border-t border-border pt-3 text-xs text-muted-foreground">
            <p className="font-semibold text-foreground">{order.merchant.name}</p>
            <p>{order.merchant.address}</p>
          </div>
        </section>

        <DirectionsAndWhatsAppButtons order={order} />

        {payAtWarung && !outForDelivery && <PayAtWarungCard order={order} />}
        {canRequestCancel(order) && <CancelRequestCard order={order} />}
      </div>

      <div className="contents lg:sticky lg:top-20 lg:flex lg:flex-col lg:gap-4">
        <OrderItemsCard order={order} />
      </div>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={(o) => !confirmReceived.isPending && setConfirmOpen(o)}
        title="Pesanan sudah diterima?"
        description="Pastikan makanan sudah kamu terima dengan baik. Setelah dikonfirmasi, pesanan akan ditandai selesai."
        confirmLabel="Ya, sudah diterima"
        cancelLabel="Belum"
        loading={confirmReceived.isPending}
        onConfirm={() => confirmReceived.mutate()}
      />
    </div>
  );
}
