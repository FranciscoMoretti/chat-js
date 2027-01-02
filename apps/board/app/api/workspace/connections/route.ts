import { z } from "zod";
import { authorizeBoard } from "@/lib/workspace/access";
import { legacyId } from "@/lib/workspace/policy";
import { readBoardJson } from "@/lib/workspace/body";
import { verifyChannel } from "@/lib/workspace/channels";
import { usesBoardServiceAuth } from "@/lib/local-board";
import { channel } from "@/lib/project";
import { participantName, participantChannel } from "@/lib/board/participants";
import { issueConnection, revokeConnection } from "@/lib/board/connections";

const grant = z.strictObject({
  name: participantName,
  channel: participantChannel,
  tasks: z.boolean().default(false),
});
const revoke = z.strictObject({ id: z.uuid() });
const handle = async (request: Request) => {
  const member = await authorizeBoard(request);
  if (member instanceof Response) {
    return member;
  }
  if (
    member.role !== "owner" ||
    member.workspace.id !== legacyId ||
    !member.canGenerate ||
    !usesBoardServiceAuth()
  ) {
    return new Response(null, { status: 403 });
  }
  const body = await readBoardJson(request, 1024);
  if (body instanceof Response) {
    return body;
  }
  if (request.method === "DELETE") {
    const key = revoke.safeParse(body);
    if (!key.success) {
      return new Response(null, { status: 400 });
    }
    const denied = await member.revalidate();
    if (denied) {
      return denied;
    }
    await revokeConnection(key.data.id);
    return new Response(null, { status: 204 });
  }
  const input = grant.safeParse(body);
  if (!input.success) {
    return new Response(null, { status: 400 });
  }
  const path = channel(input.data.channel);
  const denied = await verifyChannel(member, path);
  if (denied) {
    return denied;
  }
  const result = await issueConnection(
    input.data.name,
    path,
    member.user.id,
    input.data.tasks
  );
  return result
    ? Response.json(result, {
        status: 201,
        headers: { "cache-control": "private, no-store" },
      })
    : new Response(null, { status: 409 });
};
export const POST = handle;
export const DELETE = handle;
