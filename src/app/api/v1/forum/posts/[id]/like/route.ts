import { getDb } from "@/db";
import { requireUser } from "@/server/auth/session";
import { handle, ok, parseUuid } from "@/server/http";
import { toggleForumPostLike } from "@/server/services/forum";

type Ctx = { params: Promise<{ id: string }> };

export const POST = handle<Ctx>(async (_req, { params }) => {
  const actor = await requireUser();
  const { id } = await params;
  const postId = parseUuid(id, "post_id");
  return ok(await toggleForumPostLike(getDb(), actor, postId));
});
