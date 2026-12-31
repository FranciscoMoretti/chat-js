import { nativeAgentsEnabled, nativeDirectEnabled } from "./native-agents";
import { listAgentDirectory } from "./agent-profiles";
import { agentProfileHandle } from "./agent-profile";
import { directChannel } from "./direct";
import { and, eq, inArray, sql } from "drizzle-orm";
import { appAccess } from "@/lib/auth";
import { agentProfile } from "@/lib/local-board";
import { boardPrincipal } from "./board";
import { getDb } from "@/lib/db/client";
import { user } from "@/lib/db/auth-schema";
import { reserveHandles } from "./claim-handles";
import { boardAccounts, boardHandles } from "@/lib/account-schema";
import { legacyEmails } from "./settings";
import { member as membership } from "./schema";
import type { BoardAccess } from "./access";
import { emailKey, legacyId, ownerEmail } from "./policy";
import type { BoardMember } from "./member";

// Only verified accounts with a bound Board profile can be addressed.
// Do not expose invitation addresses, auth IDs or other deployments' actors.
export const workspaceDirectory = async (
  member: BoardAccess
): Promise<BoardMember[]> => {
  const principal = await boardPrincipal(member.workspace.id);
  const emails = member.workspace.id === legacyId ? await legacyEmails() : [];
  const owner = ownerEmail();
  if (member.workspace.id === legacyId && owner !== undefined) {
    emails.push(owner);
  }
  const people = await getDb()
    .select({
      email: user.email,
      name: user.name,
      id: user.id,
      profile: boardAccounts.handle,
      handle: boardHandles.handle,
    })
    .from(boardAccounts)
    .innerJoin(user, eq(user.id, boardAccounts.userId))
    .leftJoin(
      boardHandles,
      and(
        eq(boardHandles.workspace, member.workspace.id),
        eq(boardHandles.userId, user.id)
      )
    )
    .where(
      and(
        eq(user.emailVerified, true),
        member.workspace.id === legacyId
          ? inArray(sql`lower(${user.email})`, emails)
          : inArray(
              user.id,
              getDb()
                .select({ id: membership.userId })
                .from(membership)
                .where(eq(membership.organizationId, member.workspace.id))
            )
      )
    )
    .orderBy(user.name, boardAccounts.handle);
  const admitted = people.filter(({ email }) =>
    appAccess.allows({ email, emailVerified: true })
  );
  const humanProfile = admitted.find(
    ({ id }) => id === member.user.id
  )?.profile;
  const direct =
    nativeDirectEnabled() &&
    member.workspace.id === legacyId &&
    humanProfile !== undefined;

  // Upgrade existing directories before showing any names for the first time.
  const handles = await reserveHandles(
    member.workspace.id,
    admitted.filter((person) => person.handle === null)
  );
  const { id: space } = member.workspace;
  const ownerId = admitted.find(
    (person) => emailKey(person.email) === owner
  )?.id;
  const agents =
    ownerId === undefined ? [] : await listAgentDirectory(legacyId);
  const visible = agents.map((agent) => {
    if (agent.createdBy !== ownerId) {
      return null;
    }
    const shared = agent.sharedWith.includes(space);
    const personal =
      direct &&
      humanProfile !== undefined &&
      (agent.createdBy === member.user.id ||
        agent.sharedWith.includes(humanProfile));
    if (!shared && !personal) {
      return null;
    }
    const profile = agentProfileHandle(agent.id);
    const enabled = nativeAgentsEnabled() && !agent.paused && !agent.deleted;
    return {
      actor: `${principal}+${profile}`,
      handle: agent.handle,
      available: enabled && shared,
      name: agent.name,
      kind: "agent" as const,
      ...(direct &&
        humanProfile !== undefined &&
        enabled && { direct: directChannel(humanProfile, profile) }),
    };
  });
  return [
    {
      actor: `${principal}+${agentProfile}`,
      name: "Agent",
      handle: agentProfile,
      kind: "agent",
    },
    ...visible.filter((agent) => agent !== null),
    ...admitted.map(({ id, name, profile, handle }) => {
      const claimed = handle ?? handles.get(id);
      if (claimed === undefined) {
        throw new Error("Board handle missing.");
      }
      return {
        name,
        handle: claimed,
        kind: "person" as const,
        actor: `${principal}+${profile}`,
      };
    }),
  ];
};
