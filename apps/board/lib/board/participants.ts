import { createHash } from "node:crypto";
import { z } from "zod";
import { scopeProfile } from "./permissions.ts";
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
      tasks: z.boolean().default(false),
      sha256: z.string().regex(/^[a-f0-9]{64}$/u),
    })
  )
  .max(64);

// The profile is assigned here. A scoped request without a profile cannot
// use Board's inbox, and a caller-chosen profile could impersonate another actor.
export const participantGrant = (
  id: string,
  handle: string,
  path: string,
  tasks: boolean
) => ({
  identity: { id: `local:user:${id}`, handle, kind: "person" as const },
  path,
  profile: "client",
  tasks,
  permissions: tasks
    ? (["read", "post", "label"] as const)
    : (["read", "post"] as const),
});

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
  return participantGrant(handle, handle, channel(grant.channel), grant.tasks);
};

const message = z.object({
  channel: z.string().optional(),
  re: z.string().optional(),
  text: z.string().min(1).max(16_000),
  id: z.string().optional(),
});

// Board checks the target channel and claim token. Keep its broader label
// permission behind these specific lease operations, never general label writes.
const taskWrite =
  /^\/tasks\/(?:claim|[\w-]+\/(?:claim|renew|release|complete|fail))$/u;
const read =
  /^\/(?:me(?:\/inbox(?:\/events)?)?|messages(?:\/[\w-]+)?|threads|events|channels)$/u;

export const participantRequest = async (
  request: Request,
  grant: ReturnType<typeof participantGrant>
) => {
  const url = new URL(request.url);
  const path = url.pathname.slice("/api/board".length);
  const post = request.method === "POST";
  const allowed =
    request.method === "GET"
      ? read.test(path) || (grant.tasks && path === "/tasks")
      : post &&
        (path === "/messages" ||
          path === "/me/inbox/read" ||
          (grant.tasks && taskWrite.test(path)));
  if (!allowed) {
    return new Response(null, { status: 403 });
  }
  const headers = new Headers({
    authorization: request.headers.get("authorization") ?? "",
  });
  scopeProfile(headers, grant.profile, grant);
  let body: string | undefined;
  if (post) {
    const input = await readBoardJson(request, 65_536);
    if (input instanceof Response) {
      return input;
    }
    if (path === "/messages") {
      const parsed = message.safeParse(input);
      if (!parsed.success) {
        return new Response(null, { status: 400 });
      }
      if (
        parsed.data.channel !== undefined &&
        parsed.data.channel !== grant.path
      ) {
        return new Response(null, { status: 403 });
      }
      body = JSON.stringify({ ...parsed.data, noSync: true });
    } else {
      if (
        path === "/tasks/claim" &&
        !z.object({ channel: z.literal(grant.path) }).safeParse(input).success
      ) {
        return new Response(null, { status: 403 });
      }
      body = JSON.stringify(input);
    }
    headers.set("content-type", "application/json");
  }
  return new Request(url, {
    method: request.method,
    body,
    headers,
    signal: request.signal,
  });
};
