import { createHash } from "node:crypto";
import { z } from "zod";
import { channel } from "../project.ts";
import { readBoardJson } from "../workspace/body.ts";
import { isDemoDeployment } from "../workspace/demo.ts";

import { validChannel, channelNameLimit } from "../workspace/channel-name.ts";

export const participantChannel = z
  .string()
  .max(channelNameLimit)
  .regex(validChannel);
export const participantName = z.string().regex(/^[a-z][a-z0-9-]{0,22}$/u);
const participants = z
  .array(
    z.strictObject({
      name: participantName,
      channel: participantChannel,
      sha256: z.string().regex(/^[a-f0-9]{64}$/u),
    })
  )
  .max(64);

// An operator grants one independently revocable credential per participant.
// Only the digest lives on the Board server.
export const participantFor = (
  token: string | null,
  config = process.env.BOARD_PARTICIPANTS
) => {
  if (
    config === undefined ||
    token === null ||
    token.length < 32 ||
    isDemoDeployment()
  ) {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(config);
  } catch {
    return null;
  }
  const entries = participants.safeParse(parsed);
  if (!entries.success) {
    return null;
  }
  const digest = createHash("sha256").update(token).digest("hex");
  const grants = entries.data.filter((entry) => entry.sha256 === digest);
  const grant = grants.at(0);
  if (
    !grant ||
    grants.length !== 1 ||
    entries.data.some((entry) => entry !== grant && entry.name === grant.name)
  ) {
    return null;
  }
  const handle = `guest-${grant.name}`;
  return {
    channel: channel(grant.channel),
    identity: { id: `local:user:${handle}`, handle, kind: "person" as const },
  };
};

const message = z.object({
  channel: z.string().optional(),
  re: z.string().optional(),
  text: z.string().min(1).max(16_000),
  id: z.string().optional(),
});

// Rebuild the request. A participant may never select a service profile,
// widen its grant, register a watcher, assign work or relay a post to Slack.
export const participantRequest = async (
  request: Request,
  grant: NonNullable<ReturnType<typeof participantFor>>
) => {
  const path = new URL(request.url).pathname;
  const read =
    request.method === "GET" &&
    /^\/api\/board\/(?:me|messages(?:\/[\w-]+)?|threads|events)$/u.test(path);
  const write = request.method === "POST" && path === "/api/board/messages";
  if (!read && !write) {
    return new Response(null, { status: 403 });
  }
  const headers = new Headers({
    "x-board-can": `${grant.channel}=read,post`,
    authorization: request.headers.get("authorization") ?? "",
  });
  let body: string | undefined;
  if (write) {
    const parsed = message.safeParse(await readBoardJson(request, 65_536));
    if (!parsed.success) {
      return new Response(null, { status: 400 });
    }
    if (
      parsed.data.channel !== undefined &&
      parsed.data.channel !== grant.channel
    ) {
      return new Response(null, { status: 403 });
    }
    body = JSON.stringify({ ...parsed.data, noSync: true });
    headers.set("content-type", "application/json");
  }
  return new Request(request.url, {
    method: request.method,
    body,
    headers,
    signal: request.signal,
  });
};
