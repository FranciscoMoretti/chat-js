import { createHmac } from "node:crypto";
import { getEveEnv } from "./connection-env";

export const chatCallbackPath = "/api/agent/chat";

// The trusted worker and web host already share a deployment secret. A
// callback credential must never be accepted as a user gateway credential.
export const chatCallbackAuthorization = (): string => {
  const token = createHmac("sha256", getEveEnv().EVE_GATEWAY_SECRET)
    .update("chatjs:worker-to-chat:v1")
    .digest("base64url");
  return `Bearer ${token}`;
};
