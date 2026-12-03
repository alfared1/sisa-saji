import { getDb } from "@/db";
import { CreateForumReplyBody } from "@/lib/contracts";
import { requireUser } from "@/server/auth/session";
import { handle, ok, parseJson, parseUuid } from "@/server/http";
import { createForumReply } from "@/server/services/forum";

type Ctx = { params: Promise<{ id: string }> };

export const POST = handle<Ctx>(async (req, { params }) => {
  const actor = await requireUser();
  const { id } = await params;
  const postId = parseUuid(id, "post_id");
  const body = await parseJson(req, CreateForumReplyBody);
  const res = await createForumReply(getDb(), actor, postId, body);
  return ok(res, { status: 201 });
});
