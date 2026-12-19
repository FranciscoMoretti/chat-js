import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { user } from "@/lib/db/auth-schema";
import { invitation, preferences } from "./schema";
import { configuredMembers, ownerEmail } from "./policy";

export const invitedEmails = async () => {
  const allowed = new Set(configuredMembers());
  for (const { email, granted } of await db.select().from(invitation)) {
    if (granted) {
      allowed.add(email);
    } else {
      allowed.delete(email);
    }
  }
  allowed.delete(ownerEmail() ?? "");
  return [...allowed].toSorted();
};

export const workspaceSettings = async (
  account: { id: string; email: string; name: string },
  role: "owner" | "member"
) => {
  const [row] = await db
    .select()
    .from(preferences)
    .where(eq(preferences.userId, account.id));
  return {
    profile: {
      userId: account.id,
      name: account.name,
      email: account.email,
      notifications: {
        mentions: row?.mentions ?? true,
        replies: row?.replies ?? true,
        tasks: row?.tasks ?? true,
      },
    },
    role,
    invitations: role === "owner" ? await invitedEmails() : [],
  };
};

export type WorkspaceSettings = Awaited<ReturnType<typeof workspaceSettings>>;

export const saveProfile = async (
  id: string,
  name: string,
  notifications?: WorkspaceSettings["profile"]["notifications"]
) => {
  await db.transaction(async (tx) => {
    await tx.update(user).set({ name }).where(eq(user.id, id));
    if (!notifications) {
      return;
    }
    await tx
      .insert(preferences)
      .values({ userId: id, ...notifications })
      .onConflictDoUpdate({ target: preferences.userId, set: notifications });
  });
};

export const setInvitation = async (
  email: string,
  granted: boolean,
  changedBy: string
) => {
  const decision = { granted, changedBy, changedAt: new Date() };
  await db
    .insert(invitation)
    .values({ email, ...decision })
    .onConflictDoUpdate({ target: invitation.email, set: decision });
};
