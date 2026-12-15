import { randomUUID } from "node:crypto";
import {
  signSessionClaims,
  verifySessionClaims,
} from "@/chatjs/integrations/chat/session-credentials";
import { z } from "zod";

import { GUEST_POLICY } from "@/chatjs/plugins/guest-chat/guest-policy";

const MINIMUM_IDENTIFIER_LENGTH = 1;
const GUEST_CREDENTIAL_PURPOSE = "disposable-guest:v2";
const GUEST_SESSION_DURATION_MS = GUEST_POLICY.credentialDurationMs;

const claimsSchema = z
  .object({
    expiresAt: z.number().int().positive(),
    policyId: z.uuid(),
    purpose: z.enum(["chat", "cleanup"]).default("chat"),
    modelId: z.string().min(MINIMUM_IDENTIFIER_LENGTH),
    ownerId: z.uuid(),
    sessionId: z.string().min(MINIMUM_IDENTIFIER_LENGTH).optional(),
  })
  .strict();

const issueGuestCredential = (claims: z.infer<typeof claimsSchema>): string =>
  signSessionClaims(GUEST_CREDENTIAL_PURPOSE, claimsSchema.parse(claims));

const newGuestClaims = (
  modelId: string
): {
  expiresAt: number;
  policyId: string;
  purpose: "chat";
  modelId: string;
  ownerId: ReturnType<typeof randomUUID>;
} => ({
  expiresAt: Date.now() + GUEST_SESSION_DURATION_MS,
  policyId: randomUUID(),
  purpose: "chat",
  modelId,
  ownerId: randomUUID(),
});

const readGuestCredential = (
  token: string | null
): z.infer<typeof claimsSchema> | null => {
  const claims = claimsSchema.safeParse(
    verifySessionClaims(GUEST_CREDENTIAL_PURPOSE, token)
  );
  return claims.success && claims.data.expiresAt > Date.now()
    ? claims.data
    : null;
};
export {
  GUEST_SESSION_DURATION_MS,
  issueGuestCredential,
  newGuestClaims,
  readGuestCredential,
};
