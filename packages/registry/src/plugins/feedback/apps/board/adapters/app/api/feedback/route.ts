import { threadVotes } from "@/chatjs/plugins/feedback/board-queries";
import { z } from "zod";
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
  let change: z.infer<typeof vote> | undefined;
  if (request.method === "POST") {
    const body = await readBoardJson(request);
    if (body instanceof Response) {
      return body;
    }
    const input = vote.safeParse(body);
    if (!input.success) {
      return new Response(null, { status: 400 });
    }
    change = input.data;
  }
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
  if (change && revisions.get(change.messageId) !== change.revision) {
    return new Response(null, { status: 404 });
  }
  if (change) {
    const denied = await member.revalidate();
    if (denied) {
      return denied;
    }
  }
  const storageKey = member.threadKey(rootId);
  const votes = await threadVotes(member.user.id, storageKey, change);
  return Response.json(
    votes.filter(
      ({ messageId, revision }) => revisions.get(messageId) === revision
    ),
    { headers: { "cache-control": "private, no-store" } }
  );
};

export const GET = feedback;
export const POST = feedback;
