import { and, eq, inArray, sql } from "drizzle-orm";
import { legacyId } from "./policy";
import { boardAccounts, boardHandles } from "../account-schema";
import { user } from "../db/auth-schema";
import { getDb } from "../db/client";
import { appAccess } from "../auth";
import type { BoardAccess } from "./access";
import { workspaceList } from "./membership";
import { legacyEmails } from "./settings";
import { nativeDirectEnabled } from "./native-agents";

// Only show current verified Board identities and spaces the creator owns.
export const agentAudiences = async (owner: BoardAccess["user"]) => {
  const workspaces = await workspaceList(owner);
  const spaces = workspaces
    .filter((space) => space.role === "owner")
    .map(({ id, name }) => ({ id, name, kind: "workspace" as const }));
  if (!nativeDirectEnabled()) {
    return spaces;
  }
  const people = await getDb()
    .select({
      id: boardAccounts.handle,
      account: user,
      handle: boardHandles.handle,
    })
    .from(boardAccounts)
    .innerJoin(user, eq(user.id, boardAccounts.userId))
    .innerJoin(
      boardHandles,
      and(
        eq(boardHandles.userId, user.id),
        eq(boardHandles.workspace, legacyId)
      )
    )
    .where(
      and(
        eq(user.emailVerified, true),
        inArray(sql`lower(${user.email})`, await legacyEmails())
      )
    )
    .orderBy(user.name);
  const allowed = people
    .filter(
      ({ account }) => account.id !== owner.id && appAccess.allows(account)
    )
    .map(({ id, account, handle }) => ({
      id,
      name: `${account.name} (@${handle})`,
      kind: "person" as const,
    }));
  return [...spaces, ...allowed];
};
