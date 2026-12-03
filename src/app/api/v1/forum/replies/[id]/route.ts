import { getDb } from "@/db";
import { requireUser } from "@/server/auth/session";
import { handle, ok, parseUuid } from "@/server/http";
import { deleteForumReply } from "@/server/services/forum";

type Ctx = { params: Promise<{ id: string }> };

export const DELETE = handle<Ctx>(async (_req, { params }) => {
  const actor = await requireUser();
  const { id } = await params;
  const replyId = parseUuid(id, "reply_id");
  return ok(await deleteForumReply(getDb(), actor, replyId));
});
