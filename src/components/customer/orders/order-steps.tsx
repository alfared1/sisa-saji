import { CheckIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const ONLINE_STEPS = ["Kunci porsi", "Bayar", "Ambil", "Selesai"] as const;
/** Cash tickets pay at the counter when they collect, so paying and collecting are one step. */
const CASH_STEPS = ["Kunci porsi", "Bayar & ambil", "Selesai"] as const;
const DELIVERY_ONLINE_STEPS = ["Kunci porsi", "Bayar", "Disiapkan", "Diantar", "Selesai"] as const;
const DELIVERY_CASH_STEPS = ["Kunci porsi", "Disiapkan", "Diantar", "Selesai"] as const;

export type OrderStepKey = "pay" | "collect" | "deliver" | "done";

/**
 * Where the buyer is in the order. Done steps get a check, the current one a thick ring and aria-current.
 */
export function OrderSteps({
  at,
  cash = false,
  delivery = false,
  className,
}: {
  at: OrderStepKey;
  cash?: boolean;
  delivery?: boolean;
  className?: string;
}) {
  const steps = delivery
    ? cash
      ? DELIVERY_CASH_STEPS
      : DELIVERY_ONLINE_STEPS
    : cash
      ? CASH_STEPS
      : ONLINE_STEPS;
  const current = delivery
    ? cash
      ? { pay: 1, collect: 1, deliver: 2, done: 3 }[at]
      : { pay: 1, collect: 2, deliver: 3, done: 4 }[at]
    : cash
      ? { pay: 1, collect: 1, deliver: 1, done: 2 }[at]
      : { pay: 1, collect: 2, deliver: 2, done: 3 }[at];
  const colsCls =
    steps.length === 5 ? "grid-cols-5" : steps.length === 4 ? "grid-cols-4" : "grid-cols-3";
  return (
    <ol aria-label="Tahap pesanan" className={cn("grid gap-1", colsCls, className)}>
      {steps.map((label, i) => {
        // The last step is reached, not worked on: show it done.
        const done = i < current || (at === "done" && i === current);
        const active = !done && i === current;
        return (
          <li key={label} aria-current={i === current ? "step" : undefined} className="flex flex-col items-center gap-1.5 text-center">
            <span
              className={cn(
                "grid size-7 place-items-center rounded-full text-[13px] font-extrabold tabular-nums",
                done && "bg-primary text-primary-foreground",
                active && "border-[3px] border-primary bg-card text-secondary-foreground",
                !done && !active && "border-2 border-input bg-card text-muted-foreground",
              )}
            >
              {done ? <CheckIcon className="size-4 stroke-3" aria-hidden /> : i + 1}
            </span>
            <span className={cn("text-xs leading-tight", done || active ? "font-bold text-foreground" : "font-semibold text-muted-foreground")}>
              {label}
              {done && <span className="sr-only"> (selesai)</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
