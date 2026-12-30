import { restrictedAccess } from "@/lib/access-config";
import { readSessionBody } from "@/chatjs/shared/chat/session-operations";
import {
  createGuestRuntimeSession,
  bindGuestRuntimeSession,
} from "@/chatjs/plugins/guest-chat/guest-queries";
import { sessionRequestIpHash } from "@/chatjs/shared/chat/session-address";
import { GUEST_POLICY } from "@/chatjs/plugins/guest-chat/guest-policy";
import {
  issueGuestCredential,
  newGuestClaims,
} from "@/chatjs/plugins/guest-chat/guest-credential";
import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";
import { prepareBrowserSession } from "@/chatjs/shared/chat/scoped-sessions";
import { loadEveModelDefinition } from "@/lib/eve/model-selection";

import { z } from "zod";

const MINIMUM_MODEL_ID_LENGTH = 1;
const GUEST_CREATION_TIMEOUT_MS = 60_000;

const input = z
  .object({ modelId: z.string().min(MINIMUM_MODEL_ID_LENGTH) })
  .strict();

/**
 * Starts a guest Eve session and returns a browser-safe, session-scoped credential.
 * The creation credential remains server-side; the client keeps the guest credential in memory.
 * @param {Request} request - Same-origin request containing the selected guest model.
 * @returns {Promise<Response>} JSON with the guest session details, or an error response.
 */
export const POST = async (
  request: ReadonlyNativeSurface<Request>
): Promise<Response> => {
  if (restrictedAccess) {
    return new Response(null, { status: 403 });
  }
  const session = prepareBrowserSession(request);
  if (session === "forbidden") {
    return new Response(null, { status: 403 });
  }
  const value = input.safeParse(await readSessionBody(request));
  if (!value.success || value.data.modelId !== GUEST_POLICY.modelId) {
    return Response.json(
      { error: "Choose an available guest model." },
      { status: 400 }
    );
  }
  if (session === "unconfigured") {
    return Response.json(
      { error: "Configure APP_URL before starting guest chats." },
      { status: 503 }
    );
  }
  await loadEveModelDefinition(value.data.modelId);
  let ipHash: string;
  try {
    ipHash = sessionRequestIpHash(request);
  } catch {
    return Response.json(
      { error: "Guest admission is unavailable." },
      { status: 503 }
    );
  }
  const claims = newGuestClaims(GUEST_POLICY.modelId);
  const admission = await createGuestRuntimeSession({
    ownerId: claims.ownerId,
    modelId: GUEST_POLICY.modelId,
    ipHash,
    credentialExpiresAt: new Date(claims.expiresAt),
    requestsPerMinute: GUEST_POLICY.requestsPerMinute,
    sessionsPerHour: GUEST_POLICY.sessionsPerHour,
  });
  if (admission.status !== "ready") {
    return Response.json(
      { error: "Guest limit reached. Please try again later or sign in." },
      { status: 429 }
    );
  }
  claims.policyId = admission.guest.id;
  const sessionId = await session.open({
    ownerId: claims.ownerId,
    operationId: claims.policyId,
    credential: issueGuestCredential(claims),
    signal: AbortSignal.timeout(GUEST_CREATION_TIMEOUT_MS),
  });
  if (sessionId === null) {
    return Response.json(
      { error: "Could not start chat. Please try again." },
      { status: 502 }
    );
  }
  if (
    !(await bindGuestRuntimeSession(claims.policyId, claims.ownerId, sessionId))
  ) {
    return Response.json(
      { error: "Could not bind guest session. Please try again." },
      { status: 502 }
    );
  }
  return Response.json(
    {
      baseUrl: session.connected ? "/api/eve-guest" : undefined,
      credential: issueGuestCredential({ ...claims, sessionId }),
      expiresAt: claims.expiresAt,
      sessionId,
    },
    { headers: { "cache-control": "no-store" } }
  );
};
