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
