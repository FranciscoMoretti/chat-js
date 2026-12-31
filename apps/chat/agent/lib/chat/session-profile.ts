import type { ApprovalPolicy } from "eve/tools/approval";
import { isAccountSession } from "../../../lib/eve/session-identity";
import type { SessionProfile } from "@/chatjs/core/session/contracts";

/** Native callers and account sessions do not need an optional session provider. */
export const findSessionProfile = async (session: {
  readonly auth: {
    readonly initiator: { readonly authenticator?: string } | null;
  };
}): Promise<SessionProfile | null> => {
  const authenticator = session.auth.initiator?.authenticator;
  if (
    isAccountSession(session) ||
    authenticator?.startsWith("chatjs-") !== true
  ) {
    return null;
  }
  // Load the optional providers only for sessions they own.
  const { installedSessionProfiles } =
    await import("@/chatjs/generated/installed-session-profiles");
  const profiles = installedSessionProfiles.filter(
    (candidate) => candidate.authenticator === authenticator
  );
  if (profiles.length > 1) {
    throw new Error("Multiple session profiles use the same authenticator.");
  }
  const profile = profiles.at(0);
  if (!profile) {
    throw new Error("This session profile is not installed.");
  }
  return profile;
};

export const allowSessionTool = async ({
  session,
  toolName,
}: Parameters<ApprovalPolicy>[0]) => {
  const profile = await findSessionProfile(session);
  return profile?.toolNames?.has(toolName) ?? true;
};
