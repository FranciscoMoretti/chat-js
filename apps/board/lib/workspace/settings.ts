import { withMembershipLock } from "./membership-lock";
import { cancelMemberSchedules } from "./schedules";
import type { BoardAccess } from "./access";
import { changeMembership, workspaceMembers } from "./organizations";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { user } from "@/lib/db/auth-schema";
import { invitation, preferences } from "./schema";
import { legacyId, configuredMembers, ownerEmail } from "./policy";

import type { Workspace } from "./membership";

export const legacyEmails = async () => {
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

const memberList = async (
  workspace: Workspace
): Promise<{ email: string; status: "member" | "pending" | "granted" }[]> => {
  if (workspace.role !== "owner") {
    return [];
  }
  if (workspace.id === legacyId) {
    const emails = await legacyEmails();
    return emails.map((email) => ({
      email,
      status: "granted" as const,
    }));
  }
  return await workspaceMembers(workspace.id);
};

export const workspaceSettings = async (
  account: { id: string; email: string; name: string },
  workspace: Workspace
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
    role: workspace.role,
    workspaceId: workspace.id,
    invitations: await memberList(workspace),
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
  owner: BoardAccess,
  headers: Headers
) => {
  const workspaceId = owner.workspace.id;
  if (workspaceId !== legacyId) {
    return await changeMembership(
      workspaceId,
      email,
      granted,
      headers,
      owner.revalidate
    );
  }
  return await withMembershipLock(workspaceId, email, async () => {
    const denied = await owner.revalidate();
    if (denied) {
      return denied;
    }
    const decision = {
      granted,
      changedBy: owner.user.id,
      changedAt: new Date(),
    };
    await db
      .insert(invitation)
      .values({ email, ...decision })
      .onConflictDoUpdate({ target: invitation.email, set: decision });
    if (!granted) {
      try {
        await cancelMemberSchedules(email);
      } catch {
        return Response.json(
          {
            error:
              "Access was removed. Scheduled messages could not be cancelled. Retry removal.",
          },
          { status: 502 }
        );
      }
    }
    return null;
  });
};
