import {
  nativeAgentsEnabled,
  nativeAgentProtocolPath,
  nativeAgentRegistration,
} from "../workspace/native-agents";
import { nativeAgentGrant } from "../workspace/native-agent-grants";
import { directPrefix, parseDirectAgentProfile } from "../workspace/direct";
import { channel } from "../project";

const messageId = "(?:[1-9]\\d*|msg_[a-zA-Z0-9_-]+)";
const thread = new RegExp(`^/messages/${messageId}$`, "u");
const write = new RegExp(
  `^(?:/messages|/messages/${messageId}/typing|/tasks/${messageId}/(?:claim|renew|release|complete|block|fail))$`,
  "u"
);
const ack = /^\/watchers\/matches\/[a-zA-Z0-9_-]+\/ack$/u;

// Called only after the Board service credential has been verified. Native
// watcher pulls must be unprofiled. Session operations keep the declared
// agent identity and workspace grant; the original Factory route stays scoped.
export const nativeAgentProtocol = async (
  request: Request
): Promise<Request | Response> => {
  if (!nativeAgentsEnabled()) {
    return new Response(null, { status: 404 });
  }
  const url = new URL(request.url);
  const path = url.pathname.slice(nativeAgentProtocolPath.length);
  const headers = new Headers(request.headers);
  const profile = headers.get("x-board-profile");
  headers.delete("x-board-profile");
  headers.delete("x-board-can");
  url.pathname = `/api/board${path}`;
  const registration = request.method === "POST" && path === "/watchers";
  const watcher =
    registration ||
    (request.method === "GET" && path === "/watchers/matches") ||
    (request.method === "POST" && ack.test(path));
  if (!watcher) {
    const reading =
      request.method === "GET" && (path === "/me" || thread.test(path));
    const writing = request.method === "POST" && write.test(path);
    if (!reading && !writing) {
      return new Response(null, { status: 404 });
    }
    if (profile === null) {
      if (writing) {
        return new Response(null, { status: 403 });
      }
      headers.set("x-board-can", `${channel()}/=read;${directPrefix}=read`);
    } else {
      const grant = await nativeAgentGrant(profile);
      if (
        !grant ||
        (parseDirectAgentProfile(profile) && path.startsWith("/tasks/"))
      ) {
        return new Response(null, { status: 403 });
      }
      headers.set("x-board-profile", profile);
      headers.set(
        "x-board-can",
        `${grant.path}=${grant.permissions.join(",")}`
      );
    }
  }
  if (registration) {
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
    ...(request.body && { body: request.body, duplex: "half" }),
  });
};
