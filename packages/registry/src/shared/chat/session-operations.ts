import { z } from "zod";
import type {
  SessionAuthentication,
  SessionProfile,
} from "@/chatjs/core/session/contracts";
import { safeStreamQuery, sessionEndpoint } from "@/lib/eve/session-requests";
import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";

/** Read a small session command without buffering an unbounded HTTP request. */
export const readSessionBody = async (
  request: ReadonlyNativeSurface<Request>
): Promise<unknown> => {
  const reader = request.clone().body?.getReader();
  if (!reader) {
    return null;
  }
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = "";
  try {
    for (;;) {
      // oxlint-disable-next-line eslint/no-await-in-loop -- Read and bound each sequential stream chunk before requesting the next.
      const part = await reader.read();
      if (part.done) {
        break;
      }
      bytes += part.value.byteLength;
      if (bytes > 24_000) {
        void reader.cancel();
        return null;
      }
      text += decoder.decode(part.value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
};

const bearer = "Bearer ";
const sessionPath =
  /^\/(?<id>[A-Za-z0-9_-]+)(?:\/(?<action>stream|cancel|end))?$/u;
const maxTurnIdLength = 200;
const create = z.strictObject({ operationId: z.string().min(1) });
const send = z.strictObject({
  message: z.string().trim().min(1),
  turnPolicy: z.literal("steer").optional(),
});
const cancel = z.strictObject({
  turnId: z.string().min(1).max(maxTurnIdLength).optional(),
});
const end = z.strictObject({ reason: z.string().optional() });

export type SessionOperation =
  | { kind: "create"; operationId: string }
  | { kind: "stream"; sessionId: string }
  | { kind: "send"; sessionId: string; message: string; turnPolicy?: "steer" }
  | { kind: "cancel"; sessionId: string; turnId?: string }
  | { kind: "end"; sessionId: string; reason?: string };

export const readOperation = async (
  request: ReadonlyNativeSurface<Request>,
  prefix = ""
): Promise<SessionOperation | null> => {
  const url = new URL(request.url);
  if (!url.pathname.startsWith(prefix + sessionEndpoint)) {
    return null;
  }
  const suffix = url.pathname.slice(prefix.length + sessionEndpoint.length);
  const path = sessionPath.exec(suffix);
  const sessionId = path?.groups?.id;
  const action = path?.groups?.action;
  if (
    request.method === "GET" &&
    sessionId !== undefined &&
    action === "stream" &&
    safeStreamQuery(url.searchParams)
  ) {
    return { kind: "stream", sessionId };
  }
  if (request.method !== "POST" || url.search || action === "stream") {
    return null;
  }
  if (!suffix) {
    const parsed = create.safeParse(await readSessionBody(request));
    return parsed.success ? { kind: "create", ...parsed.data } : null;
  }
  if (sessionId === undefined) {
    return null;
  }
  return parseCommand(sessionId, action, await readSessionBody(request));
};

const parseCommand = (
  sessionId: string,
  action: string | undefined,
  body: unknown
): SessionOperation | null => {
  if (action === "end") {
    const parsed = end.safeParse(body);
    return parsed.success ? { kind: "end", sessionId, ...parsed.data } : null;
  }
  if (action === "cancel") {
    const parsed = cancel.safeParse(body);
    return parsed.success
      ? { kind: "cancel", sessionId, ...parsed.data }
      : null;
  }
  const parsed = send.safeParse(body);
  return parsed.success ? { kind: "send", sessionId, ...parsed.data } : null;
};

/** Adapt a scoped policy to the native EVE channel without consuming its request body. */
export const defineScopedAuthenticator =
  (
    authorize: (context: {
      readonly credential: string;
      readonly operation: Readonly<SessionOperation>;
    }) => Promise<SessionAuthentication | null>
  ): NonNullable<SessionProfile["authenticate"]> =>
  async (request) => {
    const header = request.headers.get("authorization");
    if (header === null || !header.startsWith(bearer)) {
      return null;
    }
    const credential = header.slice(bearer.length);
    if (!credential) {
      return null;
    }
    const operation = await readOperation(request);
    return operation ? await authorize({ credential, operation }) : null;
  };
