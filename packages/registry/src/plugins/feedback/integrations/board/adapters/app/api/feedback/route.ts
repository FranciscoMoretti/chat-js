import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { boardFeedback } from "@/chatjs/plugins/feedback/board-schema";
import { db } from "@/lib/db/client";
import { authorizeBoard } from "@/lib/workspace/access";
import { readBoardJson } from "@/lib/workspace/body";
import { readBoardThread } from "@/lib/workspace/thread";

const vote = z.strictObject({
  messageId: z.string(),
  revision: z.int(),
  type: z.enum(["up", "down"]),
});

const feedback = async (request: Request) => {
  const member = await authorizeBoard(request);
  if (member instanceof Response) {
    return member;
  }
  const rootId = new URL(request.url).searchParams.get("thread") ?? "";
  const result = await readBoardThread(member, rootId);
  if (result instanceof Response) {
    return result;
  }
  const { agentActor, thread } = result;
  const revisions = new Map(
    thread.replies
      .filter((reply) => !reply.deleted && reply.by.actor === agentActor)
      .map((reply) => [reply.id, reply.revision])
  );
  const userId = member.user.id;
  if (request.method === "POST") {
    const body = await readBoardJson(request);
    if (body instanceof Response) {
      return body;
    }
    const input = vote.safeParse(body);
    if (!input.success) {
      return new Response(null, { status: 400 });
    }
    const { messageId, revision, type } = input.data;
    if (revisions.get(messageId) !== revision) {
      return new Response(null, { status: 404 });
    }
    const value = { revision, isUpvoted: type === "up" };
    await db
      .insert(boardFeedback)
      .values({ userId, rootId, messageId, ...value })
      .onConflictDoUpdate({
        target: [
          boardFeedback.userId,
          boardFeedback.rootId,
          boardFeedback.messageId,
        ],
        set: value,
      });
  }
  const votes = await db
    .select({
      messageId: boardFeedback.messageId,
      revision: boardFeedback.revision,
      isUpvoted: boardFeedback.isUpvoted,
    })
    .from(boardFeedback)
    .where(
      and(eq(boardFeedback.userId, userId), eq(boardFeedback.rootId, rootId))
    );
  return Response.json(
    votes.filter(
      ({ messageId, revision }) => revisions.get(messageId) === revision
    ),
    { headers: { "cache-control": "private, no-store" } }
  );
};

export const GET = feedback;
export const POST = feedback;
