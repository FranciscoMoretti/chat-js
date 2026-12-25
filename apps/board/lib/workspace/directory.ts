import { and, eq, inArray, sql } from "drizzle-orm";
import { appAccess } from "@/lib/auth";
import { agentProfile } from "@/lib/local-board";
import { boardPrincipal } from "./board";
import { getDb } from "@/lib/db/client";
import { user } from "@/lib/db/auth-schema";
import { boardAccounts } from "@/lib/account-schema";
import { legacyEmails } from "./settings";
import { member as membership } from "./schema";
import type { BoardAccess } from "./access";
import { legacyId, ownerEmail } from "./policy";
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
      handle: boardAccounts.handle,
    })
    .from(boardAccounts)
    .innerJoin(user, eq(user.id, boardAccounts.userId))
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
  return [
    {
      actor: `${principal}+${agentProfile}`,
      name: "Agent",
      handle: agentProfile,
      kind: "agent",
    },
    ...people
      .filter(({ email }) => appAccess.allows({ email, emailVerified: true }))
      .map(({ name, handle }) => ({
        name,
        handle,
        kind: "person" as const,
        actor: `${principal}+${handle}`,
      })),
  ];
};
