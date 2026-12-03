import type { Metadata } from "next";

import { ForumView } from "@/components/forum/forum-view";
import { ShellHeader } from "@/components/shell/customer-shell";

export const metadata: Metadata = {
  title: "Forum Komunitas",
  description: "Ruang interaksi bebas antara pembeli dan mitra warung di Larisin.",
};

export default function CustomerForumPage() {
  return (
    <div>
      <ShellHeader>
        <div>
          <h1 className="text-lg font-bold tracking-tight">Forum Komunitas</h1>
          <p className="text-xs text-muted-foreground lg:text-sm">
            Obrolan terbuka antara pembeli dan mitra warung Larisin
          </p>
        </div>
      </ShellHeader>

      <div className="px-4 pt-3 pb-10">
        <ForumView mode="customer" />
      </div>
    </div>
  );
}
