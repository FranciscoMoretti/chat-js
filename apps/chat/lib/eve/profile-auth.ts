import { z } from "zod";
import { readSessionBody, sessionEndpoint } from "./session-requests";
import type { ReadonlyNativeSurface } from "../readonly-native-surface";
import type { SessionAuthentication } from "@/chatjs/core/session/contracts";
import { callChatApp } from "./call-chat-app";

// Only scoped EVE commands need application admission. Never proxy cookies,
// owner headers, gateway credentials or arbitrary URLs to an authenticator.
const command = z.strictObject({
  authorization: z.string().regex(/^Bearer \S+$/u),
  path: z.string().startsWith(sessionEndpoint),
  method: z.enum(["GET", "POST"]),
  body: z.json().optional(),
});
const identity = z.strictObject({
  attributes: z.record(z.string(), z.string()),
  authenticator: z.string().min(1),
  issuer: z.string(),
  principalId: z.string().min(1),
  principalType: z.string().min(1),
  subject: z.string(),
});

const profiles = async () => {
  const { installedSessionProfiles } =
    await import("@/chatjs/generated/installed-session-profiles");
  return installedSessionProfiles.filter(
    (profile) => profile.authenticate !== undefined
  );
};

const authorize = async (request: ReadonlyNativeSurface<Request>) => {
  for (const profile of await profiles()) {
    // oxlint-disable-next-line eslint/no-await-in-loop -- Only the first authenticator to accept may consume admission.
    const result = await profile.authenticate?.(request);
    if (result) {
      return result.authenticator === profile.authenticator &&
        result.authenticator !== "chatjs-gateway"
        ? result
        : null;
    }
  }
  return null;
};

export const authorizeProfileCommand = async (
  input: unknown,
  signal?: AbortSignal
) => {
  const { authorization, path, method, body } = command.parse(input);
  const url = new URL(path, "https://chat.invalid");
  if (url.pathname + url.search !== path) {
    return null;
  }
  return await authorize(
    new Request(url, {
      headers: { authorization, "content-type": "application/json" },
      method,
      body: JSON.stringify(body),
      signal,
    })
  );
};

export const authenticateProfile = async (
  request: ReadonlyNativeSurface<Request>
): Promise<SessionAuthentication | null> => {
  if (process.env.CHAT_APP_ORIGIN === undefined) {
    return await authorize(request);
  }
  const installed = await profiles();
  const authorization = request.headers.get("authorization");
  if (authorization?.startsWith("Bearer ") !== true || !installed.length) {
    return null;
  }
  const url = new URL(request.url);
  const body =
    request.method === "POST" ? await readSessionBody(request) : undefined;
  if (body === null) {
    return null;
  }
  const result = identity.safeParse(
    await callChatApp(
      "profile",
      {
        method: request.method,
        authorization,
        path: url.pathname + url.search,
        body,
      },
      request.signal
    )
  );
  return result.success &&
    result.data.authenticator !== "chatjs-gateway" &&
    installed.some(
      (profile) => profile.authenticator === result.data.authenticator
    )
    ? result.data
    : null;
};
