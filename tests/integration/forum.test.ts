import { randomInt } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { Db } from "@/db/client";
import { merchants, merchantStaff, users } from "@/db/schema";
import { ApiError } from "@/server/http";
import { sessionUserView } from "@/server/services/auth/session-user";
import {
  createForumPost,
  createForumReply,
  deleteForumPost,
  deleteForumReply,
  getForumPost,
  listForumPosts,
  toggleForumPostLike,
} from "@/server/services/forum";
import { reseed, testDb } from "../helpers/db";

let db: Db;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = testDb());
  await reseed(db);
});

afterAll(async () => close());

async function createBuyer(name: string) {
  const [user] = await db
    .insert(users)
    .values({
      fullName: name,
      phoneNumber: `+62895${String(randomInt(0, 10 ** 8)).padStart(8, "0")}`,
    })
    .returning();
  const session = await sessionUserView(db, user.id);
  if (!session) throw new Error("Failed to load session user");
  return session;
}

describe("forum komunal", () => {
  it("loads seeded posts publicly and filters by topic and search keyword", async () => {
    const all = await listForumPosts(db, { limit: 30 }, null);
    expect(all.total).toBeGreaterThanOrEqual(4);
    expect(all.posts.some((p) => p.author.role === "PENJUAL" && p.author.merchant_slug)).toBe(true);
    expect(all.posts.some((p) => p.author.role === "PEMBELI")).toBe(true);

    const promo = await listForumPosts(db, { topic: "PROMO_WARUNG", limit: 30 }, null);
    expect(promo.posts.length).toBeGreaterThanOrEqual(1);
    expect(promo.posts.every((p) => p.topic === "PROMO_WARUNG")).toBe(true);

    const filtered = await listForumPosts(db, { q: "wadah makan", limit: 30 }, null);
    expect(filtered.posts.some((p) => p.body.toLowerCase().includes("wadah makan"))).toBe(true);
  });

  it("lets buyers and merchants converse, like/unlike, and preserves cashier merchant badge", async () => {
    const buyer = await createBuyer("Nadia Kusuma");
    const [merchant] = await db.select().from(merchants).limit(1);
    const owner = await sessionUserView(db, merchant.ownerUserId);
    expect(owner).not.toBeNull();

    // Buyer creates a question post
    const created = await createForumPost(db, buyer, {
      topic: "REKOMENDASI",
      title: "Ada menu ayam malam ini sekitar kampus?",
      body: "Mau cari porsi ayam hangat untuk makan malam bareng teman kos.",
    });
    expect(created.author.role).toBe("PEMBELI");
    expect(created.author.display_name).toBe("Nadia K.");
    expect(created.can_delete).toBe(true);
    expect(created.replies_count).toBe(0);

    // Merchant owner replies
    const merchantReply = await createForumReply(db, owner!, created.id, {
      body: "Kami baru buka stok ayam geprek diskon 50%, silakan mampir ya!",
    });
    expect(merchantReply.reply.author.role).toBe("PENJUAL");
    expect(merchantReply.reply.author.merchant_name).toBe(merchant.merchantName);
    expect(merchantReply.reply.author.merchant_slug).toBe(merchant.slug);
    expect(merchantReply.replies_count).toBe(1);

    // Cashier linked to merchant also gets PENJUAL + merchant attribution
    const cashierBuyer = await createBuyer("Rudi Kasir");
    await db.insert(merchantStaff).values({
      merchantId: merchant.id,
      userId: cashierBuyer.id,
    });
    const cashier = await sessionUserView(db, cashierBuyer.id);
    const cashierReply = await createForumReply(db, cashier!, created.id, {
      body: "Stok tinggal 4 porsi lagi ya kak!",
    });
    expect(cashierReply.reply.author.role).toBe("PENJUAL");
    expect(cashierReply.reply.author.merchant_id).toBe(merchant.id);
    expect(cashierReply.replies_count).toBe(2);

    // Like & unlike toggles deterministically
    const like1 = await toggleForumPostLike(db, owner!, created.id);
    expect(like1).toEqual({ liked: true, likes_count: 1 });
    const like2 = await toggleForumPostLike(db, owner!, created.id);
    expect(like2).toEqual({ liked: false, likes_count: 0 });

    // Other user sees replies and cannot delete someone else's post/reply
    const viewerView = await getForumPost(db, created.id, owner);
    expect(viewerView.replies).toHaveLength(2);
    expect(viewerView.can_delete).toBe(false);
    expect(viewerView.replies?.[0].can_delete).toBe(true);
    expect(viewerView.replies?.[1].can_delete).toBe(false);

    await expect(deleteForumPost(db, owner!, created.id)).rejects.toThrowError(ApiError);
    await expect(deleteForumReply(db, buyer, merchantReply.reply.id)).rejects.toThrowError(ApiError);

    // Deleting own reply decrements count; deleting post cascades remaining replies
    await deleteForumReply(db, owner!, merchantReply.reply.id);
    const afterReplyDelete = await getForumPost(db, created.id, buyer);
    expect(afterReplyDelete.replies_count).toBe(1);
    expect(afterReplyDelete.replies).toHaveLength(1);

    await deleteForumPost(db, buyer, created.id);
    await expect(getForumPost(db, created.id, buyer)).rejects.toThrowError(ApiError);
  });
});
