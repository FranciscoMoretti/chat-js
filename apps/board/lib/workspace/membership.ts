import { and, eq } from "drizzle-orm";
import { db } from "../db/client";
import { user } from "../db/auth-schema";
import { invitation, member, workspaces } from "./schema";
import { isDemoDeployment } from "./demo";
import {
  boardMembership,
  emailKey,
  legacyId,
  workspaceCapabilities,
} from "./policy";

type Account = Pick<
  typeof user.$inferSelect,
  "id" | "email" | "emailVerified" | "name"
> & { image?: string | null };
export interface Workspace {
  id: string;
  name: string;
  image: string | null;
  role: "owner" | "member";
  capabilities: ReturnType<typeof workspaceCapabilities>;
}
export const workspacePrefix = (id: string, legacy: string) =>
  id === legacyId ? legacy : `w-${id}`;

const legacyMembership = async (
  account: Account
): Promise<Workspace | null> => {
  if (isDemoDeployment()) {
    return null;
  }
  const [decision] = await db
    .select({ granted: invitation.granted })
    .from(invitation)
    .where(eq(invitation.email, emailKey(account.email)));
  const role = boardMembership(account, process.env, decision?.granted);
  return role
    ? {
        id: legacyId,
        name: "Team workspace",
        image: null,
        role,
        capabilities: workspaceCapabilities(legacyId),
      }
    : null;
};

const memberships = async (
  account: Account,
  id?: string
): Promise<Workspace[]> => {
  const rows = await db
    .select({
      id: workspaces.id,
      role: member.role,
      image: user.image,
      name: user.name,
    })
    .from(workspaces)
    .innerJoin(user, eq(workspaces.ownerId, user.id))
    .innerJoin(member, eq(member.organizationId, workspaces.id))
    .where(
      and(
        eq(member.userId, account.id),
        id === undefined ? undefined : eq(workspaces.id, id)
      )
    );
  return rows.map((row) => ({
    id: row.id,
    name: row.name.trim()
      ? `${row.name.trim().split(/\s+/u)[0]}’s workspace`
      : "My workspace",
    image: row.image,
    role: row.role === "owner" ? "owner" : "member",
    capabilities: workspaceCapabilities(row.id),
  }));
};

// The unique owner constraint serializes concurrent first visits. A forwarded
// link is a selector only. Never fall back to a different Board on a miss.
export const workspaceList = async (account: Account) => {
  if (!account.emailVerified || !emailKey(account.email)) {
    return [];
  }
  // Create the organization and owner in one transaction. The generic
  // createOrganization endpoint also allows callers to choose a slug and
  // cannot enforce one personal workspace per user across concurrent requests.
  await db.transaction(async (tx) => {
    const id = crypto.randomUUID();
    const created = await tx
      .insert(workspaces)
      .values({
        id,
        ownerId: account.id,
        slug: `board-${id}`,
        name: `${account.name}’s workspace`,
        logo: account.image,
        demo: isDemoDeployment(),
      })
      .onConflictDoNothing({ target: workspaces.ownerId })
      .returning({ id: workspaces.id });
    if (created.length) {
      await tx.insert(member).values({
        id: crypto.randomUUID(),
        organizationId: id,
        userId: account.id,
        role: "owner",
      });
    }
  });
  const [personal, legacy] = await Promise.all([
    memberships(account),
    legacyMembership(account),
  ]);
  personal.sort(
    (a, b) =>
      Number(b.role === "owner") - Number(a.role === "owner") ||
      a.name.localeCompare(b.name)
  );
  if (legacy) {
    personal.push(legacy);
  }
  return personal;
};

export const workspaceFor = async (account: Account, id: string) => {
  if (!account.emailVerified || !emailKey(account.email)) {
    return null;
  }
  if (id === legacyId) {
    return await legacyMembership(account);
  }
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(id)) {
    return null;
  }
  const allowed = await memberships(account, id);
  return allowed.at(0) ?? null;
};
