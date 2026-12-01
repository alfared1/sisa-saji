import Image from "next/image";
import { cn } from "@/lib/utils";

export function LogoMark({ className, title = "Larisin", loading }: { className?: string; title?: string; loading?: "eager" | "lazy" }) {
  return <Image src="/icons/icon-192.png?v=larisin" width={192} height={192} alt={title} loading={loading} unoptimized className={cn("size-9 shrink-0", className)} />;
}

export function Logo({
  className,
  markClassName,
  tone = "default",
}: {
  className?: string;
  markClassName?: string;
  tone?: "default" | "onImpact";
}) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <LogoMark className={markClassName} title="" />
      <span className={cn("text-lg font-extrabold tracking-tight text-primary", tone === "onImpact" && "text-white")}>
        Larisin
      </span>
    </span>
  );
}
