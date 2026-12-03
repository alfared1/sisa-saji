"use client";

/**
 * Asisten Larisin: role-aware AI virtual assistant for both customers (discovery,
 * active orders, impact) and merchants (LightGBM surplus predictions, pricing
 * simulations, daily sales, wallet & reviews).
 */
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useMutation } from "@tanstack/react-query";
import {
  ArrowRightIcon,
  BotIcon,
  Loader2Icon,
  RotateCcwIcon,
  SendHorizontalIcon,
  SparklesIcon,
} from "lucide-react";
import {
  ResponsiveSheet,
  ResponsiveSheetContent,
  ResponsiveSheetDescription,
  ResponsiveSheetHeader,
  ResponsiveSheetTitle,
} from "@/components/common/responsive-sheet";
import { FoodThumb } from "@/components/customer/food-thumb";
import { formatDistance } from "@/components/customer/lib/format";
import { Button } from "@/components/ui/button";
import { ApiClientError, api } from "@/lib/api/client";
import {
  ASSISTANT_HISTORY_MAX_TURNS,
  ASSISTANT_MESSAGE_MAX_LENGTH,
  type AssistantActionCard,
  type AssistantMode,
  type AssistantRequestBody,
  type AssistantResponse,
} from "@/lib/contracts";
import { formatClockId, formatIdr } from "@/lib/time";
import { cn } from "@/lib/utils";
import { useLocationStore } from "@/stores/location";

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  at: string | null;
  modelLabel?: string;
  cards?: AssistantActionCard[];
};

const INITIAL_SUGGESTIONS: Record<AssistantMode, string[]> = {
  customer: [
    "Cari makan hemat maks Rp 12.000",
    "Menu terdekat di bawah 500 m",
    "Cek pesanan aktif saya",
    "Lihat dampak pangan saya",
  ],
  merchant: [
    "Prediksi surplus malam ini",
    "Simulasi saran harga 8 porsi",
    "Ringkasan penjualan hari ini",
    "Menu kemarin yang bisa dipasang lagi",
  ],
};

function welcomeMessage(mode: AssistantMode): ChatMessage {
  return {
    id: `welcome-${mode}`,
    role: "assistant",
    at: null,
    modelLabel: mode === "merchant" ? "Asisten Larisin (LightGBM + DB)" : "Asisten Larisin (PostGIS + DB)",
    content:
      mode === "merchant"
        ? "Halo! Saya Asisten Larisin untuk warungmu. Tanyakan prediksi surplus malam ini, simulasi saran harga, omzet hari ini, atau menu kemarin yang siap dipasang lagi."
        : "Halo! Saya Asisten Larisin. Tanyakan menu surplus hemat di sekitarmu, diskon terdekat, status pesanan, atau dampak panganmu.",
  };
}

function ActionCardItem({ card, onNavigate }: { card: AssistantActionCard; onNavigate: () => void }) {
  if (card.kind === "batch") {
    return (
      <Link
        href={card.href}
        onClick={onNavigate}
        className="flex items-center justify-between gap-3 rounded-2xl bg-card p-2.5 ring-1 ring-border transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <FoodThumb
          category={card.category ?? "MAKANAN_BERAT"}
          alt=""
          sampleLabel={card.title}
          className="size-12 shrink-0 rounded-xl"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <p className="truncate text-sm font-bold text-foreground">{card.title}</p>
            <span className="shrink-0 rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-bold text-primary tabular-nums">
              -{card.discount_pct}%
            </span>
          </div>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">{card.subtitle}</p>
          {card.distance_m !== null && (
            <p className="mt-0.5 text-[11px] font-semibold text-primary tabular-nums">
              {formatDistance(card.distance_m)}
            </p>
          )}
        </div>
        <div className="shrink-0 text-right">
          <p className="text-sm font-extrabold text-deal tabular-nums">{formatIdr(card.price_idr)}</p>
          <p className="text-[11px] text-muted-foreground line-through tabular-nums">
            {formatIdr(card.original_price_idr)}
          </p>
        </div>
      </Link>
    );
  }

  if (card.kind === "order") {
    return (
      <Link
        href={card.href}
        onClick={onNavigate}
        className="flex items-center justify-between gap-3 rounded-2xl bg-card p-3 ring-1 ring-border transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-foreground">{card.title}</p>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">{card.subtitle}</p>
        </div>
        {card.pickup_code ? (
          <span className="shrink-0 rounded-xl bg-deep px-2.5 py-1 text-xs font-extrabold tracking-wide text-on-deep tabular-nums">
            {card.pickup_code}
          </span>
        ) : (
          <ArrowRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        )}
      </Link>
    );
  }

  if (card.kind === "prediction") {
    return (
      <Link
        href={card.href}
        onClick={onNavigate}
        className="flex items-center justify-between gap-3 rounded-2xl bg-deep p-3 text-on-deep transition-opacity hover:opacity-95 focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold">{card.title}</p>
          <p className="mt-0.5 truncate text-xs text-leaf">{card.subtitle}</p>
          <p className="mt-1 text-[11px] text-on-deep/80">
            Model {card.model_version} · Peluang habis {card.sellout_pct}%
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-xl leading-none font-extrabold tabular-nums">~{card.portions}</p>
          <p className="mt-0.5 text-[11px] text-leaf">porsi</p>
        </div>
      </Link>
    );
  }

  if (card.kind === "quote") {
    return (
      <Link
        href={card.href}
        onClick={onNavigate}
        className="flex items-center justify-between gap-3 rounded-2xl bg-card p-3 ring-1 ring-border transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-foreground">{card.title}</p>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">{card.subtitle}</p>
          <p className="mt-0.5 text-[11px] font-semibold text-primary tabular-nums">
            Peluang habis {card.sellout_pct}% · Diskon {card.discount_pct}%
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-sm font-extrabold text-deal tabular-nums">{formatIdr(card.recommended_price_idr)}</p>
          <p className="text-[11px] font-semibold text-primary">Pasang</p>
        </div>
      </Link>
    );
  }

  return (
    <Link
      href={card.href}
      onClick={onNavigate}
      className="flex items-center justify-between gap-3 rounded-2xl bg-card p-3 ring-1 ring-border transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-bold text-foreground">{card.title}</p>
        <p className="mt-0.5 truncate text-xs text-muted-foreground">{card.subtitle}</p>
      </div>
      <ArrowRightIcon className="size-4 shrink-0 text-primary" aria-hidden />
    </Link>
  );
}

export function AssistantSheet({
  mode,
  open,
  onOpenChange,
  pathname,
}: {
  mode: AssistantMode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pathname?: string;
}) {
  return (
    <ResponsiveSheet open={open} onOpenChange={onOpenChange}>
      <AssistantSheetBody key={mode} mode={mode} open={open} onOpenChange={onOpenChange} pathname={pathname} />
    </ResponsiveSheet>
  );
}

function AssistantSheetBody({
  mode,
  open,
  onOpenChange,
  pathname,
}: {
  mode: AssistantMode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pathname?: string;
}) {
  const inputId = useId();
  const [text, setText] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>(() => [welcomeMessage(mode)]);
  const [suggestions, setSuggestions] = useState<string[]>(() => INITIAL_SUGGESTIONS[mode]);
  const listEnd = useRef<HTMLLIElement>(null);

  const lat = useLocationStore((s) => s.lat);
  const lng = useLocationStore((s) => s.lng);
  const radiusM = useLocationStore((s) => s.radius_m);
  const locationLabel = useLocationStore((s) => s.label);

  const lastMessageId = messages.at(-1)?.id;
  useEffect(() => {
    if (open && lastMessageId) {
      listEnd.current?.scrollIntoView({ block: "end" });
    }
  }, [open, lastMessageId]);

  const ask = useMutation({
    mutationFn: async (prompt: string) => {
      const history = messages
        .filter((m) => !m.id.startsWith("welcome-"))
        .slice(-ASSISTANT_HISTORY_MAX_TURNS)
        .map((m) => ({ role: m.role, content: m.content }));
      const body: AssistantRequestBody = {
        message: prompt,
        mode,
        history,
        context:
          mode === "customer"
            ? { lat, lng, radius_m: radiusM, location_label: locationLabel, pathname }
            : { pathname },
      };
      return api.post<AssistantResponse>("/assistant/chat", body);
    },
    onSuccess: (res) => {
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: res.reply,
          at: new Date().toISOString(),
          modelLabel: res.model_label,
          cards: res.cards,
        },
      ]);
      if (res.suggestions.length > 0) setSuggestions(res.suggestions);
    },
    onError: (err) => {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : "Asisten sedang tidak dapat merespons. Coba ulangi sebentar lagi.";
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          content: msg,
          at: new Date().toISOString(),
        },
      ]);
    },
  });

  const submit = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed || ask.isPending) return;
    setText("");
    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: "user", content: trimmed, at: new Date().toISOString() },
    ]);
    ask.mutate(trimmed);
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    submit(text);
  };

  const resetChat = () => {
    setMessages([welcomeMessage(mode)]);
    setSuggestions(INITIAL_SUGGESTIONS[mode]);
  };

  const nearLimit = text.length >= ASSISTANT_MESSAGE_MAX_LENGTH * 0.9;

  return (
    <ResponsiveSheetContent dialogClassName="sm:max-w-lg">
      <ResponsiveSheetHeader className="border-b border-border/70 pb-3 text-left">
          <div className="flex items-center justify-between gap-2 pr-8">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-primary">
                <SparklesIcon className="size-4" aria-hidden />
              </span>
              <div>
                <ResponsiveSheetTitle className="text-base font-bold">Asisten Larisin</ResponsiveSheetTitle>
                <ResponsiveSheetDescription className="text-xs">
                  {mode === "merchant"
                    ? "Prediksi LightGBM, saran harga, dan performa warung"
                    : `Cari surplus sekitar ${locationLabel}, pesanan & dampak`}
                </ResponsiveSheetDescription>
              </div>
            </div>
            <button
              type="button"
              onClick={resetChat}
              className="inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label="Mulai ulang percakapan"
            >
              <RotateCcwIcon className="size-3.5" aria-hidden />
              Ulang
            </button>
          </div>
        </ResponsiveSheetHeader>

        <div className="flex max-h-[min(68vh,34rem)] min-h-72 flex-col px-4 pt-2 pb-4">
          <div className="-mx-1 flex-1 overflow-y-auto px-1 py-2" aria-live="polite">
            <ul className="space-y-3">
              {messages.map((m) => (
                <li key={m.id} className={cn("flex flex-col", m.role === "user" ? "items-end" : "items-start")}>
                  {m.role === "assistant" && m.modelLabel && (
                    <span className="mb-1 inline-flex items-center gap-1 px-1 text-[10.5px] font-semibold text-muted-foreground">
                      <BotIcon className="size-3 text-primary" aria-hidden />
                      {m.modelLabel}
                    </span>
                  )}
                  <p
                    className={cn(
                      "max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed break-words whitespace-pre-wrap",
                      m.role === "user"
                        ? "rounded-br-md bg-primary text-primary-foreground"
                        : "rounded-bl-md bg-muted text-foreground",
                    )}
                  >
                    {m.content}
                  </p>
                  {m.cards && m.cards.length > 0 && (
                    <div className="mt-2 w-full max-w-[92%] space-y-2">
                      {m.cards.map((card, idx) => (
                        <ActionCardItem
                          key={`${m.id}-card-${idx}`}
                          card={card}
                          onNavigate={() => onOpenChange(false)}
                        />
                      ))}
                    </div>
                  )}
                  {m.at && (
                    <span className="mt-1 px-1 text-[10.5px] text-muted-foreground tabular-nums">
                      {formatClockId(m.at)}
                    </span>
                  )}
                </li>
              ))}
              {ask.isPending && (
                <li className="flex items-start">
                  <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-md bg-muted px-3.5 py-2.5 text-sm text-muted-foreground">
                    <Loader2Icon className="size-4 animate-spin text-primary" aria-hidden />
                    Memeriksa data terbaru…
                  </div>
                </li>
              )}
              <li ref={listEnd} aria-hidden />
            </ul>
          </div>

          <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1.5" role="group" aria-label="Pertanyaan cepat">
            {suggestions.map((q) => (
              <button
                key={q}
                type="button"
                disabled={ask.isPending}
                onClick={() => submit(q)}
                className="h-8 shrink-0 rounded-full bg-card px-3 text-xs font-semibold text-foreground ring-1 ring-border outline-none transition-colors hover:bg-brand-soft hover:text-primary focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {q}
              </button>
            ))}
          </div>

          <form onSubmit={onSubmit} className="mt-1.5 flex items-end gap-2">
            <label htmlFor={inputId} className="sr-only">
              Tanya Asisten Larisin
            </label>
            <textarea
              id={inputId}
              value={text}
              rows={1}
              maxLength={ASSISTANT_MESSAGE_MAX_LENGTH}
              placeholder={
                mode === "merchant"
                  ? "Tanya prediksi surplus, simulasi harga, atau omzet…"
                  : "Tanya menu hemat, jarak terdekat, atau pesananmu…"
              }
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  submit(text);
                }
              }}
              className="max-h-28 min-h-11 flex-1 resize-none rounded-xl bg-card px-3 py-2.5 text-sm ring-1 ring-border outline-none placeholder:text-muted-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
            />
            <Button
              type="submit"
              size="icon"
              className="size-11 shrink-0 rounded-xl"
              disabled={!text.trim() || ask.isPending}
              aria-label="Kirim ke Asisten"
            >
              {ask.isPending ? <Loader2Icon className="animate-spin" aria-hidden /> : <SendHorizontalIcon aria-hidden />}
            </Button>
          </form>

          <div className="mt-1.5 flex items-center justify-between gap-2 px-1 text-[11px] text-muted-foreground">
            <p>Jawaban bersumber dari data warung, PostGIS, dan model prediksi.</p>
            <p className={cn("shrink-0 tabular-nums", nearLimit && "font-semibold text-urgent")}>
              {text.length}/{ASSISTANT_MESSAGE_MAX_LENGTH}
            </p>
          </div>
        </div>
      </ResponsiveSheetContent>
  );
}

/** Floating launcher button + sheet, designed to sit cleanly without covering navigation or action bars. */
export function AssistantFloatingButton({
  mode,
  pathname,
  className,
}: {
  mode: AssistantMode;
  pathname?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Buka Asisten AI Larisin"
        className={cn(
          "inline-flex h-11 items-center gap-2 rounded-full bg-deep px-4 text-sm font-semibold text-on-deep shadow-float ring-1 ring-white/15 outline-none transition-transform hover:opacity-95 active:scale-95 focus-visible:ring-3 focus-visible:ring-ring/50",
          className,
        )}
      >
        <SparklesIcon className="size-4 text-leaf" aria-hidden />
        <span>Tanya AI</span>
      </button>
      <AssistantSheet mode={mode} open={open} onOpenChange={setOpen} pathname={pathname} />
    </>
  );
}
