import { and, eq, inArray, sql } from "drizzle-orm";
import type { Me } from "@vercel/board";
import { db } from "@/lib/db/client";
import { user } from "@/lib/db/auth-schema";
import { factoryBoardAccount } from "@/integrations/factory/lib/account-schema";
import { invitedEmails } from "./settings";
import { ownerEmail } from "./policy";
import type { BoardMember } from "./member";

// Only verified accounts with a bound Board profile can be addressed.
// Do not expose invitation addresses, auth IDs or other deployments' actors.
export const workspaceDirectory = async (
  agent: Me,
  viewer: Me
): Promise<BoardMember[]> => {
  const emails = await invitedEmails();
  const owner = ownerEmail();
  if (owner !== undefined) {
    emails.push(owner);
  }
  const people = await db
    .select({ name: user.name, handle: factoryBoardAccount.handle })
    .from(factoryBoardAccount)
    .innerJoin(user, eq(user.id, factoryBoardAccount.userId))
    .where(
      and(
        eq(user.emailVerified, true),
        inArray(sql`lower(${user.email})`, emails)
      )
    )
    .orderBy(user.name, factoryBoardAccount.handle);
  // The SDK scopes HTTP profiles to the principal. Local profiles use
  // board:client:<handle>. Use this request's own verified profile as the witness.
  const local = viewer.actor.startsWith("board:client:");
  return [
    { actor: agent.actor, name: "Agent", handle: "agent", kind: "agent" },
    ...people.map(({ name, handle }) => ({
      name,
      handle,
      kind: "person" as const,
      actor: local ? `board:client:${handle}` : `${viewer.principal}+${handle}`,
    })),
  ];
};
