import { agentProfileHandle } from "./agent-profile";
import { activeAgentProfile } from "./agent-profiles";
import type { Destination } from "../dispatch-wake";
import { accessEnvSchema, accessPolicy } from "../app-access";
import { restrictedAccess } from "../access-config";
import { bindHandles } from "./mentions";
import { boardPrincipal, profileRequest } from "./board";
import { withMembershipLock } from "./membership-lock";
import { boardAccounts, boardHandles } from "../account-schema";
import { member as membership } from "./schema";
import { and, eq } from "drizzle-orm";
import { getDb } from "../db/client";
import { user } from "../db/auth-schema";
import { legacyId, emailKey } from "./policy";

// EVE loads only the admission settings to stay independent of web sessions.
const appAccess = accessPolicy(
  restrictedAccess,
  accessEnvSchema.parse(process.env)
);

export const currentDestination = async ({
  workspace,
  userId,
  membershipId,
  agentId,
}: Destination) => {
  if (workspace === legacyId || !membershipId) {
    throw new Error("Invalid destination");
  }
  const rows = await getDb()
    .select({
      email: user.email,
      emailVerified: user.emailVerified,
      handle: boardHandles.handle,
      profile: boardAccounts.handle,
    })
    .from(user)
    .innerJoin(membership, eq(user.id, membership.userId))
    .innerJoin(boardAccounts, eq(user.id, boardAccounts.userId))
    .innerJoin(
      boardHandles,
      and(
        eq(boardHandles.workspace, workspace),
        eq(boardHandles.userId, user.id)
      )
    )
    .where(
      and(
        eq(user.id, userId),
        eq(membership.organizationId, workspace),
        eq(membership.id, membershipId)
      )
    );
  const account = rows.at(0);
  if (
    !account ||
    !account.emailVerified ||
    !emailKey(account.email) ||
    !appAccess.allows(account)
  ) {
    throw new Error("Workspace access expired.");
  }
  const agent =
    agentId === undefined
      ? null
      : await activeAgentProfile(agentProfileHandle(agentId), workspace);
  if (agentId !== undefined && !agent) {
    throw new Error("Agent unavailable.");
  }
  return { ...account, email: emailKey(account.email), agent };
};

export const workspaceReply =
  (destination: Destination) =>
  async (thread: string, message: { id: string; text: string }) => {
    const { email, handle, profile } = await currentDestination(destination);
    const principal = await boardPrincipal(destination.workspace);
    const text = bindHandles(
      message.text,
      new Map([[handle, `${principal}+${profile}`]])
    );
    // Serialize each part with removal, including retries, without holding
    // a database connection during model execution.
    await withMembershipLock(destination.workspace, email, async () => {
      const result = await profileRequest(
        destination.workspace,
        {
          handle:
            destination.agentId === undefined
              ? "agent"
              : agentProfileHandle(destination.agentId),
        },
        "/messages",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ...message, text, re: thread, noSync: true }),
        },
        async () => {
          const current = await currentDestination(destination);
          if (
            current.email !== email ||
            current.handle !== handle ||
            current.profile !== profile
          ) {
            throw new Error("Workspace account changed.");
          }
          return null;
        }
      );
      if (!result.ok) {
        throw Object.assign(new Error("Board answer failed"), {
          status: result.status,
        });
      }
    });
  };
