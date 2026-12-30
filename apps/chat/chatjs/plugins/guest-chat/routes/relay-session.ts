import { relayBrowserSession } from "@/chatjs/shared/chat/scoped-sessions";
import { readGuestCredential } from "../guest-credential";

const relay = async (request: Request) => {
  const credential = request.headers
    .get("authorization")
    ?.match(/^Bearer (?<token>.+)$/u)?.groups?.token;
  const claims = readGuestCredential(credential ?? null);
  if (
    credential === undefined ||
    claims?.purpose !== "chat" ||
    claims.sessionId === undefined
  ) {
    return new Response(null, { status: 401 });
  }
  return await relayBrowserSession(request, "/api/eve-guest", {
    credential,
    ownerId: claims.ownerId,
    sessionId: claims.sessionId,
  });
};

export { relay as GET, relay as POST };
