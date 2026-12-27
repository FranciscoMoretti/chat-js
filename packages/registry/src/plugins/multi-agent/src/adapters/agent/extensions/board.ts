import boardExtension from "@eve/board";
import {
  nativeAgentsEnabled,
  nativeAgentBoardUrl,
  nativeAgentWakePath,
  activeAgentProfile,
  listAgentProfiles,
  nativeAuthorActive,
  nativeTargets,
  legacyId,
  nativeProfile,
  channel,
  boardPrincipalId,
  nativeAgentGrant,
  directPrefix,
} from "@/integrations/board/native-agents";

const prefix = `${channel()}/`;
const can = {
  [prefix]: ["read", "post", "react", "label"] as const,
  [directPrefix]: ["read", "post", "react"] as const,
};

export default boardExtension({
  // A disabled mount must never pull the existing deployment's registration.
  url: nativeAgentsEnabled() ? nativeAgentBoardUrl() : "http://127.0.0.1:1",
  route: nativeAgentWakePath,
  profile: null,
  can,
  authorize: () => false,
  authorizeClaim: () => false,
  authorizeTool: async ({ tool, auth, channel: source }) => {
    const profile = nativeProfile({
      channel: source,
      session: { auth: { current: auth } },
    });
    if (profile === null || !(await activeAgentProfile(profile))) {
      return false;
    }
    return (
      tool === "complete_task" || tool === "block_task" || tool === "fail_task"
    );
  },
  multiTenant: {
    resolve: async (match) => {
      const message = match.kind === "task" ? match.task : match.message;
      if (
        !nativeAgentsEnabled() ||
        (match.kind === "message" &&
          (message.by.principal !== boardPrincipalId ||
            !(await nativeAuthorActive(message.by.profile))))
      ) {
        return [];
      }
      return await nativeTargets(
        match,
        await listAgentProfiles(legacyId),
        boardPrincipalId,
        prefix
      );
    },
    session: async ({ profile }) => {
      const grant = await nativeAgentGrant(profile);
      return grant
        ? { profile, can: { [grant.path]: grant.permissions } }
        : null;
    },
  },
});
