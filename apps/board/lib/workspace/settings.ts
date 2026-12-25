import { withMembershipLock } from "./membership-lock";
import { cancelMemberSchedules } from "./schedules";
import type { BoardAccess } from "./access";
import { changeMembership, workspaceMembers } from "./organizations";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { user } from "@/lib/db/auth-schema";
import { invitation, preferences } from "./schema";
import { legacyId, configuredMembers, ownerEmail } from "./policy";
import type { Workspace } from "./policy";

const legacyMembers = async () => {
  const allowed = new Set(configuredMembers());
  const cleanup = new Set<string>();
  for (const row of await getDb().select().from(invitation)) {
    if (row.granted) {
      allowed.add(row.email);
    } else {
      allowed.delete(row.email);
      if (row.cleanupPending) {
        cleanup.add(row.email);
      }
    }
  }
  allowed.delete(ownerEmail() ?? "");
  return { allowed: [...allowed].toSorted(), cleanup: [...cleanup].toSorted() };
};

export const legacyEmails = async () => {
  const { allowed } = await legacyMembers();
  return allowed;
};

interface WorkspaceMember {
  email: string;
  status: "member" | "pending" | "granted" | "cleanup";
}

const memberList = async (workspace: Workspace): Promise<WorkspaceMember[]> => {
  if (workspace.role !== "owner") {
    return [];
  }
  if (workspace.id === legacyId) {
    const { allowed, cleanup } = await legacyMembers();
    return [
      ...allowed.map((email) => ({ email, status: "granted" as const })),
      ...cleanup.map((email) => ({ email, status: "cleanup" as const })),
    ];
  }
  return await workspaceMembers(workspace.id);
};

export const workspaceSettings = async (
  account: { id: string; email: string; name: string },
  workspace: Workspace
) => {
  const [row] = await getDb()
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
  await getDb().transaction(async (tx) => {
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
      cleanupPending: !granted,
      changedBy: owner.user.id,
      changedAt: new Date(),
    };
    // Record the cleanup obligation in the same write that removes access.
    // Re-granting cannot erase an interrupted cancellation.
    const saved = await getDb()
      .insert(invitation)
      .values({ email, ...decision })
      .onConflictDoUpdate({
        target: invitation.email,
        set: decision,
        setWhere: granted ? eq(invitation.cleanupPending, false) : undefined,
      })
      .returning({ email: invitation.email });
    if (saved.length === 0) {
      return Response.json(
        {
          error:
            "Retry removal to cancel scheduled messages before granting access.",
        },
        { status: 409 }
      );
    }
    if (!granted) {
      try {
        await cancelMemberSchedules(email);
        await getDb()
          .update(invitation)
          .set({ cleanupPending: false })
          .where(eq(invitation.email, email));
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
