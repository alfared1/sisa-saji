import type { Metadata } from "next";

import { ForumView } from "@/components/forum/forum-view";
import { MerchantPage, MerchantPageHeader } from "@/components/merchant/ui";

export const metadata: Metadata = {
  title: "Forum Komunitas",
};

export default function MerchantForumPage() {
  return (
    <MerchantPage>
      <MerchantPageHeader
        title="Forum Komunitas"
        subtitle="Diskusi terbuka dengan pembeli dan sesama mitra warung Larisin."
        backHref="/merchant/lainnya"
      />
      <ForumView mode="merchant" />
    </MerchantPage>
  );
}
