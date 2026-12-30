import {
  managedBoard,
  nativeAgentsEnabled,
  nativeAgentProtocolPath,
  nativeAgentRegistration,
} from "../workspace/native-agents";
import { nativeAgentGrant } from "../workspace/native-agent-grants";
import { directPrefix, parseDirectAgentProfile } from "../workspace/direct";
import { agentProfile } from "../local-board";
import { channel } from "../project";
import { z } from "zod";

const messageId = "(?:[1-9]\\d*|msg_[a-zA-Z0-9_-]+)";
const thread = new RegExp(`^/messages/${messageId}$`, "u");
const textOnlyPost = z.looseObject({
  attachments: z.array(z.string()).max(0).optional(),
});
const ack = /^\/watchers\/matches\/[a-zA-Z0-9_-]+\/ack$/u;

// Board asks for its unprofiled principal before deriving an idempotent post ID.
const deploymentIdentity = (
  request: Request,
  path: string,
  profile: string | null
) => request.method === "GET" && path === "/me" && profile === null;
const isReceipt = (request: Request, path: string) =>
  (request.method === "GET" && path === "/watchers/matches") ||
  (request.method === "POST" && ack.test(path));
const scopedAgentBody = async (
  request: Request,
  path: string,
  profile: string,
  headers: Headers
): Promise<BodyInit | Response | null> => {
  // Let Board enforce scoped data operations, including its own claim
  // bookkeeping. Watch registration remains exclusively deployment-owned.
  const grant = await nativeAgentGrant(profile);
  const direct = parseDirectAgentProfile(profile) !== null;
  if (
    !grant ||
    path.startsWith("/watchers") ||
    (direct && /^\/(?:tasks|schedules|attachments)(?:\/|$)/u.test(path))
  ) {
    return new Response(null, { status: 403 });
  }
  headers.set("x-board-profile", profile);
  headers.set("x-board-can", `${grant.path}=${grant.permissions.join(",")}`);
  if (direct && request.method === "POST" && path === "/messages") {
    const input: unknown = await request
      .clone()
      .json()
      .catch(() => null);
    const post = textOnlyPost.safeParse(input);
    if (!post.success) {
      return new Response(null, { status: 400 });
    }
    headers.delete("content-length");
    return JSON.stringify({ ...post.data, noSync: true });
  }
  return request.body;
};

// Called only after the Board service credential has been verified. Native
// watcher pulls must be unprofiled. Session operations keep the declared
// agent identity and workspace grant; the original Factory route stays scoped.
export const nativeAgentProtocol = async (
  request: Request
): Promise<Request | Response> => {
  const url = new URL(request.url);
  const path = url.pathname
    .slice(nativeAgentProtocolPath.length)
    .replace(/\/+$/u, "");
  const headers = new Headers(request.headers);
  const profile = headers.get("x-board-profile");
  headers.delete("x-board-profile");
  headers.delete("x-board-can");
  url.pathname = `/api/board${path}`;
  const registration = request.method === "POST" && path === "/watchers";
  const watcher = registration || isReceipt(request, path);
  if (
    path.startsWith("/watchers") &&
    (profile !== null || request.headers.has("x-board-can"))
  ) {
    return new Response(null, { status: 403 });
  }
  let body: BodyInit | null = request.body;
  // @eve/board sends a narrowed handle for ordinary tools and an
  // unprofiled, unnarrowed handle for the deployment's match consumer.
  if (profile === null && request.headers.has("x-board-can")) {
    headers.set("x-board-profile", agentProfile);
    headers.set("x-board-can", `${channel()}/=read,post,react,label`);
  } else if (
    !nativeAgentsEnabled() &&
    !deploymentIdentity(request, path, profile)
  ) {
    return new Response(null, { status: 404 });
  } else if (profile !== null) {
    const scoped = await scopedAgentBody(request, path, profile, headers);
    if (scoped instanceof Response) {
      return scoped;
    }
    body = scoped;
  } else if (!watcher) {
    // The deployment reads the thread for routing; it never writes as a named agent.
    if (request.method !== "GET" || (path !== "/me" && !thread.test(path))) {
      return new Response(null, { status: 404 });
    }
    headers.set("x-board-can", `${channel()}/=read;${directPrefix}=read`);
  }
  if (registration) {
    if (managedBoard()) {
      return new Response(null, { status: 403 });
    }
    headers.delete("content-length");
    headers.set("content-type", "application/json");
    return new Request(url, {
      method: "POST",
      headers,
      body: JSON.stringify(nativeAgentRegistration()),
      signal: request.signal,
    });
  }
  return new Request(url, {
    method: request.method,
    headers,
    signal: request.signal,
    ...(body !== null && { body, duplex: "half" }),
  });
};
