import { isNonEmptyString } from "@/lib/is-non-empty-string";
import { env } from "@/lib/env";
import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";
import { sameOrigin } from "@/lib/eve/request-policy";
import { Client, ClientError } from "eve/client";
import { getEveConnectionOptions } from "@/lib/eve/connection-options";
import { workerDispatch } from "@/lib/eve/worker-dispatch";

interface SessionAccess {
  readonly ownerId: string;
  readonly credential: string;
  readonly signal: AbortSignal;
}

interface OpenSessionInput extends SessionAccess {
  readonly operationId: string;
}

/** Use the caller's limited credential even when connecting to the internal worker. */
const open = async (
  input: OpenSessionInput,
  origin?: string
): Promise<string | null> => {
  const { baseUrl, headers, redirect } = getEveConnectionOptions(
    input.ownerId,
    origin
  );
  const worker = workerDispatch(
    async (path, init) =>
      await fetch(new URL(path, baseUrl), {
        ...init,
        cache: "no-store",
        headers: {
          ...headers,
          authorization: `Bearer ${input.credential}`,
          "content-type": "application/json",
        },
        redirect,
      })
  );
  const result = await worker.open(input.operationId, input.signal);
  return result.ok && /^[A-Za-z0-9_-]+$/u.test(result.sessionId)
    ? result.sessionId
    : null;
};

/** Only a configured deployment origin can receive a browser-initiated session credential. */
export const prepareBrowserSession = (
  request: ReadonlyNativeSurface<Request>
) => {
  if (!sameOrigin(request, new URL(env.APP_URL ?? request.url).origin)) {
    return "forbidden";
  }
  const host = isNonEmptyString(env.VERCEL_URL)
    ? `https://${env.VERCEL_URL}`
    : env.APP_URL;
  if (!isNonEmptyString(host)) {
    return "unconfigured";
  }
  const { origin } = new URL(host);
  return { open: async (input: OpenSessionInput) => await open(input, origin) };
};

export const openScopedSession = async (input: OpenSessionInput) =>
  await open(input);

/** Resolve only on confirmed termination or explicit expiry. All other failures are retryable. */
export const retireScopedSession = async (
  input: SessionAccess & { readonly sessionId: string; readonly reason: string }
): Promise<void> => {
  const { signal } = input;
  const client = new Client({
    ...getEveConnectionOptions(input.ownerId),
    auth: { bearer: input.credential },
  });
  const session = client.sessions.attach(input.sessionId);
  const ended = async () => {
    const snapshot = await session.snapshot({ signal });
    return snapshot.events.some((event) => event.type === "session.ended");
  };
  try {
    if (await ended()) {
      return;
    }
    const retirement = await session.end({ reason: input.reason, signal });
    for await (const event of retirement.stream({ signal })) {
      if (event.type === "session.ended") {
        return;
      }
    }
    if (!(await ended())) {
      throw new Error("Session termination could not be verified.");
    }
  } catch (error) {
    if (
      !ClientError.is(error) ||
      error.status !== 410 ||
      error.code !== "session_expired"
    ) {
      throw error;
    }
  }
};
