import { timingSafeEqual } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { extractBearerToken } from "eve/channels/auth";
import type { AuthFn } from "eve/channels/auth";
import type { DynamicModelContext } from "eve";
import { serviceOrigin } from "./thread-protocol";
import type { BoardAction } from "./thread-protocol";

export const authenticator = "chatjs-board-threads";

// Check a service's own credential without exposing the account gateway secret.
export const isDedicatedChannelSecret = (
  value: string | undefined
): value is string =>
  value !== undefined &&
  value.trim() === value &&
  value.length >= 32 &&
  value !== process.env.EVE_GATEWAY_SECRET &&
  value !== process.env.AUTH_SECRET &&
  value !== process.env.BOARD_SECRET;

const link = () => {
  const secret = process.env.BOARD_WORKER_SECRET;
  if (!isDedicatedChannelSecret(secret)) {
    throw new Error("Set a dedicated BOARD_WORKER_SECRET.");
  }
  return { secret, origin: serviceOrigin(process.env.BOARD_APP_ORIGIN) };
};

export const boardId = () => link().origin;

export const authenticate: AuthFn = (request) => {
  const token = extractBearerToken(request.headers.get("authorization"));
  if (token === null || token === "") {
    return null;
  }
  const expected = Buffer.from(link().secret);
  const supplied = Buffer.from(token);
  if (
    expected.length !== supplied.length ||
    !timingSafeEqual(expected, supplied)
  ) {
    return null;
  }
  return {
    principalType: "service",
    principalId: "board",
    authenticator,
    attributes: {},
  };
};

export const deliveryThread = ({
  auth: { current, initiator },
  parent,
}: DynamicModelContext["session"]) => {
  const thread = current?.attributes.boardThread;
  if (
    parent ||
    !current ||
    !initiator ||
    current.authenticator !== authenticator ||
    initiator.authenticator !== authenticator ||
    current.principalType !== "service" ||
    initiator.principalType !== "service" ||
    current.principalId !== "board" ||
    initiator.principalId !== "board" ||
    typeof thread !== "string" ||
    thread !== initiator.attributes.boardThread ||
    typeof current.attributes.boardAddress !== "string" ||
    current.attributes.boardAddress !== initiator.attributes.boardAddress ||
    current.issuer !== `board-thread:${current.attributes.boardAddress}` ||
    current.issuer !== initiator.issuer ||
    (current.attributes.boardDirect === "1") ===
      (current.attributes.boardAmbient === "1")
  ) {
    throw new Error("Invalid Board delivery.");
  }
  return thread;
};

export const checkBoardCallback = async (signal: AbortSignal) => {
  const { origin, secret } = link();
  const response = await fetch(new URL("/api/board-agent", origin), {
    method: "HEAD",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.any([signal, AbortSignal.timeout(4000)]),
    headers: { authorization: `Bearer ${secret}` },
  });
  return response.status === 204;
};

// Only Board can turn a receipt into a destination. A fast worker can observe
// the delivery before Board commits its receipt. Retry only that explicit race.
export const boardRequest = async (
  sessionId: string,
  operation: string,
  action: BoardAction
) => {
  const { origin, secret } = link();
  const signal = AbortSignal.timeout(15_000);
  for (let attempt = 0; attempt < 8; attempt += 1) {
    // oxlint-disable-next-line eslint/no-await-in-loop -- Never retry an accepted request.
    const response = await fetch(new URL("/api/board-agent", origin), {
      method: "POST",
      redirect: "error",
      signal,
      headers: {
        authorization: `Bearer ${secret}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ sessionId, operation, action }),
    });
    if (response.ok) {
      return;
    }
    if (response.status !== 425) {
      break;
    }
    // oxlint-disable-next-line eslint/no-await-in-loop -- Wait for the dispatch transaction to commit.
    await delay(100 * (attempt + 1), undefined, { signal });
  }
  throw new Error("Board could not authorize this delivery.");
};
