import { z } from "zod";
import { sync } from "@/lib/board/sync";
import { slackMirror } from "@/lib/board/slack";
import { channel } from "@/lib/project";
import { authorizeBoard } from "@/lib/workspace/access";
import { requestBoard } from "@/lib/workspace/board";

const targets = z.object({
  targets: z.array(z.object({ key: z.string(), target: z.string() })),
});
const headers = { "cache-control": "private, no-store" };

export const GET = async (request: Request) => {
  const member = await authorizeBoard(request);
  if (member instanceof Response) {
    return member;
  }
  if (!member.workspace.capabilities.integrations) {
    return Response.json([], { headers });
  }
  const query = new URL(request.url).searchParams;
  const path = query.get("channel");
  const thread = query.get("thread");
  if (
    path?.startsWith(`${channel()}/`) !== true ||
    (thread !== null && !/^(?:\d+|msg_[a-zA-Z0-9_-]+)$/u.test(thread))
  ) {
    return new Response(null, { status: 400, headers });
  }
  if (!("slack" in sync)) {
    return Response.json([], { headers });
  }

  // Member access spans the workspace prefix. Return only this channel's labels.
  if (thread === null) {
    const destinations = Object.entries(slackMirror.channels)
      .filter(([, destination]) => destination === path)
      .map(([source]) => source);
    return Response.json(destinations, { headers });
  }

  // A Board-only root can lack a remote thread. Existing threads can also
  // keep syncing after the channel mapping changes.
  const result = await requestBoard(member, `/messages/${thread}/sync`, {
    signal: request.signal,
  });
  if (!result.ok) {
    return new Response(null, { status: result.status, headers });
  }
  const { targets: records } = targets.parse(await result.json());
  const destinations = records
    .filter(({ key }) => key === "slack")
    .map(({ target }) => target.replace(/^slack:/u, ""));
  return Response.json(destinations, { headers });
};
