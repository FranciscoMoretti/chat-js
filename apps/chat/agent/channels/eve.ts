import { isNonEmptyString } from "@/lib/is-non-empty-string";
import { authenticateProfile } from "../../lib/eve/profile-auth";
import { getActiveGateway } from "../../lib/ai/active-gateway";
import { aiGatewayModelSchema } from "../../chatjs/core/gateway/models";
import { deletionPath } from "../../lib/eve/lifecycle/protocol";
import { handleWorkerDeletion } from "../../lib/eve/lifecycle/handle-deletion";
import {
  authenticateEveGateway,
  matchesGatewayCredential,
  readAccountHistory,
} from "../../lib/eve/gateway-auth";
import { fetchEveChannelFile } from "../../lib/eve/channel-files";

import { eveChannel } from "eve/channels/eve";
import { nativeBranchHistory } from "../lib/chat/branch-history";

import { callChatApp } from "../../lib/eve/call-chat-app";
import { POST } from "eve/channels";
import {
  chatBindings,
  chatReadyPath,
  chatModelsPath,
} from "../../lib/eve/chat-ready";

const channel = eveChannel({
  auth: [
    async (request) =>
      await authenticateEveGateway(
        request,
        async () => await authenticateProfile(request)
      ),
  ],
  fetchFile: fetchEveChannelFile,
  onMessage: async ({ eve }) => {
    const reservationId = eve.caller?.attributes?.chatjsReservationId;
    if (eve.sessionId !== undefined || typeof reservationId !== "string") {
      return { auth: eve.caller };
    }
    const capture = await readAccountHistory(eve.caller, reservationId);
    return {
      auth: eve.caller,
      ...(capture === null ? {} : { history: nativeBranchHistory(capture) }),
    };
  },
});

// Mount the probe with the Chat gateway. It never creates a user or a session.
export default {
  ...channel,
  routes: [
    ...channel.routes,
    POST(deletionPath, handleWorkerDeletion),
    POST(chatModelsPath, async (request) => {
      if (
        !isNonEmptyString(process.env.CHAT_APP_ORIGIN) ||
        !matchesGatewayCredential(request)
      ) {
        return new Response(null, { status: 401 });
      }
      const gateway = getActiveGateway();
      const models = aiGatewayModelSchema
        .array()
        .parse(await gateway.fetchModels());
      return Response.json(
        { gateway: gateway.type, models },
        { headers: { "cache-control": "no-store" } }
      );
    }),
    POST(chatReadyPath, async (request) => {
      if (!matchesGatewayCredential(request)) {
        return new Response(null, { status: 401 });
      }
      if (
        !isNonEmptyString(process.env.CHAT_APP_ORIGIN) ||
        (await callChatApp("ready", await chatBindings(), request.signal)) !==
          true
      ) {
        return new Response(null, { status: 503 });
      }
      return new Response(null, {
        status: 204,
        headers: { "cache-control": "no-store" },
      });
    }),
  ],
};
