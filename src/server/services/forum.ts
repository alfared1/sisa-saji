import { and, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";

import type { Db } from "@/db/client";
import { forumPostLikes, forumPosts, forumReplies, merchants, users } from "@/db/schema";
import type {
  CreateForumPostBody,
  CreateForumReplyBody,
  ForumAuthorView,
  ForumLikeResponse,
  ForumListQuery,
  ForumListResponse,
  ForumPostView,
  ForumReplyView,
  ForumTopic,
  SessionUser,
} from "@/lib/contracts";
import { ApiError } from "@/server/http";
import { abbreviateName } from "@/server/services/auth/identifier";

interface AuthorRow {
  authorUserId: string;
  authorMerchantId: string | null;
  authorName: string;
  authorBadgeTier: string;
  merchantName: string | null;
  merchantSlug: string | null;
}

function toAuthorView(row: AuthorRow): ForumAuthorView {
  const isMerchant = Boolean(row.authorMerchantId && row.merchantName);
  return {
    user_id: row.authorUserId,
    display_name: abbreviateName(row.authorName),
    role: isMerchant ? "PENJUAL" : "PEMBELI",
    merchant_id: isMerchant ? row.authorMerchantId : null,
    merchant_name: isMerchant ? row.merchantName : null,
    merchant_slug: isMerchant ? row.merchantSlug : null,
    badge_tier: isMerchant ? null : row.authorBadgeTier,
  };
}

function canDeleteRow(authorUserId: string, viewer: SessionUser | null): boolean {
  if (!viewer) return false;
  return viewer.id === authorUserId || viewer.role === "ADMIN";
}

function actorMerchantId(actor: SessionUser): string | null {
  return actor.merchant_id ?? actor.cashier_of?.merchant_id ?? null;
}

function toPostView(
  row: AuthorRow & {
    id: string;
    topic: ForumTopic;
    title: string;
    body: string;
    likesCount: number;
    repliesCount: number;
    createdAt: Date;
    updatedAt: Date;
  },
  likedIds: Set<string>,
  viewer: SessionUser | null,
  replies?: ForumReplyView[],
): ForumPostView {
  return {
    id: row.id,
    topic: row.topic,
    title: row.title,
    body: row.body,
    likes_count: row.likesCount,
    replies_count: row.repliesCount,
    liked_by_me: likedIds.has(row.id),
    created_at: row.createdAt.toISOString(),
    updated_at: row.updatedAt.toISOString(),
    author: toAuthorView(row),
    can_delete: canDeleteRow(row.authorUserId, viewer),
    ...(replies ? { replies } : {}),
  };
}

/** Public list of forum discussions, filterable by topic and keyword search. */
export async function listForumPosts(
  db: Db,
  query: ForumListQuery,
  viewer: SessionUser | null,
): Promise<ForumListResponse> {
  const filters = [];
  if (query.topic) {
    filters.push(eq(forumPosts.topic, query.topic));
  }
  const keyword = query.q?.trim();
  if (keyword) {
    const pattern = `%${keyword}%`;
    filters.push(
      or(
        ilike(forumPosts.title, pattern),
        ilike(forumPosts.body, pattern),
        ilike(users.fullName, pattern),
        ilike(merchants.merchantName, pattern),
      )!,
    );
  }
  const whereClause = filters.length > 0 ? and(...filters) : undefined;

  const rows = await db
    .select({
      id: forumPosts.id,
      topic: forumPosts.topic,
      title: forumPosts.title,
      body: forumPosts.body,
      likesCount: forumPosts.likesCount,
      repliesCount: forumPosts.repliesCount,
      createdAt: forumPosts.createdAt,
      updatedAt: forumPosts.updatedAt,
      authorUserId: forumPosts.authorUserId,
      authorMerchantId: forumPosts.authorMerchantId,
      authorName: users.fullName,
      authorBadgeTier: users.badgeTier,
      merchantName: merchants.merchantName,
      merchantSlug: merchants.slug,
    })
    .from(forumPosts)
    .innerJoin(users, eq(forumPosts.authorUserId, users.id))
    .leftJoin(merchants, eq(forumPosts.authorMerchantId, merchants.id))
    .where(whereClause)
    .orderBy(desc(forumPosts.createdAt))
    .limit(query.limit);

  const likedIds = new Set<string>();
  if (viewer && rows.length > 0) {
    const likes = await db
      .select({ postId: forumPostLikes.postId })
      .from(forumPostLikes)
      .where(
        and(
          eq(forumPostLikes.userId, viewer.id),
          inArray(
            forumPostLikes.postId,
            rows.map((r) => r.id),
          ),
        ),
      );
    for (const l of likes) likedIds.add(l.postId);
  }

  return {
    posts: rows.map((row) => toPostView(row, likedIds, viewer)),
    total: rows.length,
  };
}

/** Public single thread with chronological replies. */
export async function getForumPost(
  db: Db,
  postId: string,
  viewer: SessionUser | null,
): Promise<ForumPostView> {
  const [postRow] = await db
    .select({
      id: forumPosts.id,
      topic: forumPosts.topic,
      title: forumPosts.title,
      body: forumPosts.body,
      likesCount: forumPosts.likesCount,
      repliesCount: forumPosts.repliesCount,
      createdAt: forumPosts.createdAt,
      updatedAt: forumPosts.updatedAt,
      authorUserId: forumPosts.authorUserId,
      authorMerchantId: forumPosts.authorMerchantId,
      authorName: users.fullName,
      authorBadgeTier: users.badgeTier,
      merchantName: merchants.merchantName,
      merchantSlug: merchants.slug,
    })
    .from(forumPosts)
    .innerJoin(users, eq(forumPosts.authorUserId, users.id))
    .leftJoin(merchants, eq(forumPosts.authorMerchantId, merchants.id))
    .where(eq(forumPosts.id, postId))
    .limit(1);

  if (!postRow) {
    throw new ApiError("NOT_FOUND", "Diskusi tidak ditemukan");
  }

  const replyRows = await db
    .select({
      id: forumReplies.id,
      postId: forumReplies.postId,
      body: forumReplies.body,
      createdAt: forumReplies.createdAt,
      authorUserId: forumReplies.authorUserId,
      authorMerchantId: forumReplies.authorMerchantId,
      authorName: users.fullName,
      authorBadgeTier: users.badgeTier,
      merchantName: merchants.merchantName,
      merchantSlug: merchants.slug,
    })
    .from(forumReplies)
    .innerJoin(users, eq(forumReplies.authorUserId, users.id))
    .leftJoin(merchants, eq(forumReplies.authorMerchantId, merchants.id))
    .where(eq(forumReplies.postId, postId))
    .orderBy(forumReplies.createdAt);

  const likedIds = new Set<string>();
  if (viewer) {
    const [like] = await db
      .select({ postId: forumPostLikes.postId })
      .from(forumPostLikes)
      .where(and(eq(forumPostLikes.postId, postId), eq(forumPostLikes.userId, viewer.id)))
      .limit(1);
    if (like) likedIds.add(like.postId);
  }

  const replies: ForumReplyView[] = replyRows.map((r) => ({
    id: r.id,
    post_id: r.postId,
    body: r.body,
    created_at: r.createdAt.toISOString(),
    author: toAuthorView(r),
    can_delete: canDeleteRow(r.authorUserId, viewer),
  }));

  return toPostView(postRow, likedIds, viewer, replies);
}

/** Creates a new forum discussion post on behalf of any logged-in buyer or merchant/cashier. */
export async function createForumPost(
  db: Db,
  actor: SessionUser,
  input: CreateForumPostBody,
): Promise<ForumPostView> {
  const merchantId = actorMerchantId(actor);
  const [inserted] = await db
    .insert(forumPosts)
    .values({
      authorUserId: actor.id,
      authorMerchantId: merchantId,
      topic: input.topic,
      title: input.title,
      body: input.body,
    })
    .returning({ id: forumPosts.id });

  return getForumPost(db, inserted.id, actor);
}

/** Adds a reply to a forum post and updates replies_count + updated_at atomically. */
export async function createForumReply(
  db: Db,
  actor: SessionUser,
  postId: string,
  input: CreateForumReplyBody,
): Promise<{ reply: ForumReplyView; replies_count: number }> {
  const merchantId = actorMerchantId(actor);
  const replyId = await db.transaction(async (tx) => {
    const [post] = await tx
      .select({ id: forumPosts.id })
      .from(forumPosts)
      .where(eq(forumPosts.id, postId))
      .limit(1);
    if (!post) {
      throw new ApiError("NOT_FOUND", "Diskusi tidak ditemukan");
    }

    const [inserted] = await tx
      .insert(forumReplies)
      .values({
        postId,
        authorUserId: actor.id,
        authorMerchantId: merchantId,
        body: input.body,
      })
      .returning({ id: forumReplies.id });

    await tx
      .update(forumPosts)
      .set({
        repliesCount: sql`${forumPosts.repliesCount} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(forumPosts.id, postId));

    return inserted.id;
  });

  const [row] = await db
    .select({
      id: forumReplies.id,
      postId: forumReplies.postId,
      body: forumReplies.body,
      createdAt: forumReplies.createdAt,
      authorUserId: forumReplies.authorUserId,
      authorMerchantId: forumReplies.authorMerchantId,
      authorName: users.fullName,
      authorBadgeTier: users.badgeTier,
      merchantName: merchants.merchantName,
      merchantSlug: merchants.slug,
      repliesCount: forumPosts.repliesCount,
    })
    .from(forumReplies)
    .innerJoin(forumPosts, eq(forumReplies.postId, forumPosts.id))
    .innerJoin(users, eq(forumReplies.authorUserId, users.id))
    .leftJoin(merchants, eq(forumReplies.authorMerchantId, merchants.id))
    .where(eq(forumReplies.id, replyId))
    .limit(1);

  return {
    reply: {
      id: row.id,
      post_id: row.postId,
      body: row.body,
      created_at: row.createdAt.toISOString(),
      author: toAuthorView(row),
      can_delete: true,
    },
    replies_count: row.repliesCount,
  };
}

/** Toggles the current user's like on a post. */
export async function toggleForumPostLike(
  db: Db,
  actor: SessionUser,
  postId: string,
): Promise<ForumLikeResponse> {
  return db.transaction(async (tx) => {
    const [post] = await tx
      .select({ id: forumPosts.id })
      .from(forumPosts)
      .where(eq(forumPosts.id, postId))
      .limit(1);
    if (!post) {
      throw new ApiError("NOT_FOUND", "Diskusi tidak ditemukan");
    }

    const deleted = await tx
      .delete(forumPostLikes)
      .where(and(eq(forumPostLikes.postId, postId), eq(forumPostLikes.userId, actor.id)))
      .returning({ postId: forumPostLikes.postId });

    let liked = false;
    if (deleted.length > 0) {
      await tx
        .update(forumPosts)
        .set({ likesCount: sql`GREATEST(${forumPosts.likesCount} - 1, 0)` })
        .where(eq(forumPosts.id, postId));
      liked = false;
    } else {
      const inserted = await tx
        .insert(forumPostLikes)
        .values({ postId, userId: actor.id })
        .onConflictDoNothing()
        .returning({ postId: forumPostLikes.postId });
      if (inserted.length > 0) {
        await tx
          .update(forumPosts)
          .set({ likesCount: sql`${forumPosts.likesCount} + 1` })
          .where(eq(forumPosts.id, postId));
      }
      liked = true;
    }

    const [updated] = await tx
      .select({ likesCount: forumPosts.likesCount })
      .from(forumPosts)
      .where(eq(forumPosts.id, postId))
      .limit(1);

    return {
      liked,
      likes_count: updated?.likesCount ?? 0,
    };
  });
}

/** Deletes a post (only author or ADMIN). */
export async function deleteForumPost(db: Db, actor: SessionUser, postId: string): Promise<{ deleted: true }> {
  const [post] = await db
    .select({ id: forumPosts.id, authorUserId: forumPosts.authorUserId })
    .from(forumPosts)
    .where(eq(forumPosts.id, postId))
    .limit(1);

  if (!post) {
    throw new ApiError("NOT_FOUND", "Diskusi tidak ditemukan");
  }
  if (!canDeleteRow(post.authorUserId, actor)) {
    throw new ApiError("FORBIDDEN", "Kamu hanya bisa menghapus diskusi milikmu sendiri");
  }

  await db.delete(forumPosts).where(eq(forumPosts.id, postId));
  return { deleted: true };
}

/** Deletes a reply and decrements the parent post's replies_count (only author or ADMIN). */
export async function deleteForumReply(db: Db, actor: SessionUser, replyId: string): Promise<{ deleted: true }> {
  await db.transaction(async (tx) => {
    const [reply] = await tx
      .select({
        id: forumReplies.id,
        postId: forumReplies.postId,
        authorUserId: forumReplies.authorUserId,
      })
      .from(forumReplies)
      .where(eq(forumReplies.id, replyId))
      .limit(1);

    if (!reply) {
      throw new ApiError("NOT_FOUND", "Balasan tidak ditemukan");
    }
    if (!canDeleteRow(reply.authorUserId, actor)) {
      throw new ApiError("FORBIDDEN", "Kamu hanya bisa menghapus balasan milikmu sendiri");
    }

    await tx.delete(forumReplies).where(eq(forumReplies.id, replyId));
    await tx
      .update(forumPosts)
      .set({ repliesCount: sql`GREATEST(${forumPosts.repliesCount} - 1, 0)` })
      .where(eq(forumPosts.id, reply.postId));
  });

  return { deleted: true };
}
