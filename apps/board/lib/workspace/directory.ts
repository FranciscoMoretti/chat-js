import { and, eq, inArray, sql } from "drizzle-orm";
import { agentProfile } from "@/integrations/worker/lib/local-board";
import { boardPrincipal } from "./board";
import { db } from "@/lib/db/client";
import { user } from "@/lib/db/auth-schema";
import { boardAccounts } from "@/integrations/worker/lib/account-schema";
import { invitedEmails } from "./settings";
import { ownerEmail } from "./policy";
import type { BoardMember } from "./member";

// Only verified accounts with a bound Board profile can be addressed.
// Do not expose invitation addresses, auth IDs or other deployments' actors.
export const workspaceDirectory = async (): Promise<BoardMember[]> => {
  const principal = await boardPrincipal();
  const emails = await invitedEmails();
  const owner = ownerEmail();
  if (owner !== undefined) {
    emails.push(owner);
  }
  const people = await db
    .select({ name: user.name, handle: boardAccounts.handle })
    .from(boardAccounts)
    .innerJoin(user, eq(user.id, boardAccounts.userId))
    .where(
      and(
        eq(user.emailVerified, true),
        inArray(sql`lower(${user.email})`, emails)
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
    ...people.map(({ name, handle }) => ({
      name,
      handle,
      kind: "person" as const,
      actor: `${principal}+${handle}`,
    })),
  ];
};
