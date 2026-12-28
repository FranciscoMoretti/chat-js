import { isNamedAgent } from "../../lib/workspace/agent-profile.ts";
import { parseDirectAgentProfile } from "../../lib/workspace/direct.ts";

interface Source {
  channel: { kind: string; metadata: Readonly<Record<string, unknown>> };
  session: { auth: { current: { authenticator: string } | null } };
}

export const nativeProfile = ({ channel, session }: Source) => {
  const profile = channel.metadata.boardProfile;
  if (
    session.auth.current?.authenticator !== "board-watcher" ||
    typeof profile !== "string"
  ) {
    return null;
  }
  return isNamedAgent(profile) || parseDirectAgentProfile(profile) !== null
    ? profile
    : null;
};

export const nativeApprovalProfile = (
  auth: {
    authenticator: string;
    attributes: Readonly<Record<string, string | readonly string[]>>;
  } | null
) => {
  if (auth?.authenticator !== "board-watcher") {
    return null;
  }
  const profile = auth.attributes.chatjsBoardProfile;
  if (
    typeof profile === "string" &&
    (isNamedAgent(profile) || parseDirectAgentProfile(profile) !== null)
  ) {
    return profile;
  }
  return null;
};

// Eve's approval policy guards execution. Its framework/provider capabilities
// also need to be excluded from a restricted model's tool list.
export const isNativeSettlement = (name: string) =>
  /^(?:board__)?(?:complete_task|block_task|fail_task)$/u.test(name);
