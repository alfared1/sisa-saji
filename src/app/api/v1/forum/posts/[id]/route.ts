import { getDb } from "@/db";
import { getSessionUser, requireUser } from "@/server/auth/session";
import { handle, ok, parseUuid } from "@/server/http";
import { deleteForumPost, getForumPost } from "@/server/services/forum";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handle<Ctx>(async (_req, { params }) => {
  const { id } = await params;
  const postId = parseUuid(id, "post_id");
  const viewer = await getSessionUser();
  const post = await getForumPost(getDb(), postId, viewer);
  return ok({ post });
});

export const DELETE = handle<Ctx>(async (_req, { params }) => {
  const actor = await requireUser();
  const { id } = await params;
  const postId = parseUuid(id, "post_id");
  return ok(await deleteForumPost(getDb(), actor, postId));
});
