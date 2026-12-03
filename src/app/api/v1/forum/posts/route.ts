import { getDb } from "@/db";
import { CreateForumPostBody, ForumListQuery } from "@/lib/contracts";
import { getSessionUser, requireUser } from "@/server/auth/session";
import { handle, ok, parseJson, parseQuery } from "@/server/http";
import { createForumPost, listForumPosts } from "@/server/services/forum";

export const GET = handle(async (req) => {
  const viewer = await getSessionUser();
  const query = parseQuery(req, ForumListQuery);
  return ok(await listForumPosts(getDb(), query, viewer));
});

export const POST = handle(async (req) => {
  const actor = await requireUser();
  const body = await parseJson(req, CreateForumPostBody);
  const post = await createForumPost(getDb(), actor, body);
  return ok({ post }, { status: 201 });
});
