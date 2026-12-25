import { authenticateEveGateway } from "../../lib/eve/gateway-auth";
import { fetchEveChannelFile } from "../../lib/eve/channel-files";
import { resolveEveBranchHistory } from "../../lib/db/eve-branch-history";
import { eveChannel } from "eve/channels/eve";
import { nativeBranchHistory } from "../../lib/eve/branch-history";

export default eveChannel({
  auth: [
    authenticateEveGateway,
    async (request) => {
      const { installedSessionProfiles: sessionProfiles } =
        await import("../../chatjs/generated/installed-session-profiles");
      for (const profile of sessionProfiles) {
        // oxlint-disable-next-line eslint/no-await-in-loop -- Authenticators run in order and stop at the first match, as in the native channel auth chain.
        const identity = await profile.authenticate?.(request);
        if (identity) {
          return identity;
        }
      }
      return null;
    },
  ],
  fetchFile: fetchEveChannelFile,
  onMessage: async ({ eve }) => {
    const reservationId = eve.caller?.attributes?.chatjsReservationId;
    if (eve.sessionId !== undefined || typeof reservationId !== "string") {
      return { auth: eve.caller };
    }
    if (!eve.caller) {
      throw new Error("Branch history requires an authenticated owner.");
    }
    const capture = await resolveEveBranchHistory(
      eve.caller.principalId,
      reservationId
    );
    return {
      auth: eve.caller,
      ...(capture === null ? {} : { history: nativeBranchHistory(capture) }),
    };
  },
});
