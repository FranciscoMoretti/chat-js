import { restrictedAccess } from "@/lib/access-config";
import { defineScopedAuthenticator } from "@/chatjs/shared/chat/session-operations";
import type { SessionOperation } from "@/chatjs/shared/chat/session-operations";
import { GUEST_POLICY } from "@/chatjs/plugins/guest-chat/guest-policy";
import {
  readGuestRuntimePolicy,
  reserveGuestRuntimeMessage,
} from "@/chatjs/plugins/guest-chat/guest-queries";
import { readGuestCredential } from "@/chatjs/plugins/guest-chat/guest-credential";

type Claims = NonNullable<ReturnType<typeof readGuestCredential>>;

const policyMatches = (
  claims: Claims,
  policy: NonNullable<Awaited<ReturnType<typeof readGuestRuntimePolicy>>>
): boolean => {
  if (
    policy.modelId !== claims.modelId ||
    String(policy.policyVersion) !== GUEST_POLICY.version
  ) {
    return false;
  }
  if (policy.sessionId !== (claims.sessionId ?? null)) {
    return false;
  }
  if (claims.purpose === "cleanup") {
    return policy.state === "deleting";
  }
  return (
    policy.state === "active" &&
    policy.credentialExpiresAt.getTime() > Date.now() &&
    policy.expiresAt.getTime() > Date.now()
  );
};

// Cleanup can recover an interrupted creation and watch its retirement stream.
const allowsOperation = (
  claims: Claims,
  operation: Readonly<SessionOperation>
): boolean => {
  if (operation.kind === "create") {
    return (
      claims.sessionId === undefined &&
      operation.operationId === claims.policyId
    );
  }
  if (operation.sessionId !== claims.sessionId) {
    return false;
  }
  switch (operation.kind) {
    case "stream": {
      return true;
    }
    case "cancel":
    case "send": {
      return claims.purpose === "chat";
    }
    case "end": {
      return (
        operation.reason === undefined ||
        (claims.purpose === "cleanup" &&
          operation.reason === "Guest retention expired")
      );
    }
    default: {
      return false;
    }
  }
};

/** Authenticate every guest command against both signed credentials and durable policy. */
export const authenticateDisposableGuest = defineScopedAuthenticator(
  async ({ credential, operation }) => {
    const claims = readGuestCredential(credential);
    if (
      !claims ||
      (restrictedAccess && claims.purpose !== "cleanup") ||
      (claims.purpose !== "cleanup" && claims.modelId !== GUEST_POLICY.modelId)
    ) {
      return null;
    }
    const policy = await readGuestRuntimePolicy(
      claims.policyId,
      claims.ownerId
    );
    if (policy === null || !policyMatches(claims, policy)) {
      return null;
    }
    if (!allowsOperation(claims, operation)) {
      return null;
    }
    if (operation.kind === "send") {
      if (operation.message.length > GUEST_POLICY.maxMessageCharacters) {
        return null;
      }
      const admission = await reserveGuestRuntimeMessage({
        sessionId: operation.sessionId,
        ownerId: claims.ownerId,
        requestsPerMinute: GUEST_POLICY.requestsPerMinute,
        inputCharacters: operation.message.length,
        maxInputCharacters: GUEST_POLICY.maxInputCharacters,
      });
      if (admission !== "ready") {
        return null;
      }
    }
    return {
      attributes: {
        modelId: claims.modelId,
        chatjsSessionKind: "guest",
        chatjsPolicyVersion: GUEST_POLICY.version,
        chatjsPolicyId: policy.id,
      },
      authenticator: "chatjs-disposable-guest",
      issuer: "chatjs",
      principalId: claims.ownerId,
      principalType: "guest",
      subject: claims.ownerId,
    };
  }
);
