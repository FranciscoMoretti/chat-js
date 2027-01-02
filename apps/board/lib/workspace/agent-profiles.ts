import { and, eq, like, sql } from "drizzle-orm";
import { getDb } from "../db/client";
import { boardAgents } from "./schema";
import { agentProfileHandle, savedAgent } from "./agent-profile";
import type { SavedAgent } from "./agent-profile";
import type { BoardAccess } from "./access";
import { claimHandle } from "./handles";
import { projectName } from "../project";
import { boardAccounts, boardHandles } from "../account-schema";
import { user } from "../db/auth-schema";
import { workspaceFor } from "./membership";
import { accessEnvSchema, accessPolicy } from "../app-access";
import { config } from "../config";
import { nativeAgentsEnabled } from "./native-agents";
import { parseDirectAgentProfile } from "./direct";
import { legacyId } from "./policy";

const rowsFor = async (workspace: string, creator?: string) =>
  await getDb()
    .select()
    .from(boardAgents)
    .where(
      and(
        eq(boardAgents.workspace, workspace),
        eq(boardAgents.deleted, false),
        creator === undefined ? undefined : eq(boardAgents.createdBy, creator)
      )
    )
    .orderBy(boardAgents.createdAt);

export const listAgentProfiles = async (workspace: string, creator: string) => {
  const rows = await rowsFor(workspace, creator);
  return rows.map((row) => savedAgent.parse(row));
};

export const listAgentDirectory = async (workspace: string) =>
  await getDb()
    .select({
      id: boardAgents.id,
      createdBy: boardAgents.createdBy,
      handle: boardAgents.handle,
      name: boardAgents.name,
      sharedWith: boardAgents.sharedWith,
      paused: boardAgents.paused,
      deleted: boardAgents.deleted,
    })
    .from(boardAgents)
    .where(eq(boardAgents.workspace, workspace))
    .orderBy(boardAgents.createdAt);

export const mayManageAgents = (member: BoardAccess) =>
  nativeAgentsEnabled() &&
  member.workspace.id === legacyId &&
  member.role === "owner" &&
  member.canGenerate;

export const saveAgentProfile = async (
  member: BoardAccess,
  fields: Omit<SavedAgent, "id" | "revision" | "handle">,
  existing?: { id: string; revision: number }
): Promise<SavedAgent | Response> => {
  if (!mayManageAgents(member)) {
    return new Response(null, { status: 403 });
  }
  const denied = await member.revalidate();
  if (denied) {
    return denied;
  }
  const workspace = member.workspace.id;
  if (existing) {
    const [updated] = await getDb()
      .update(boardAgents)
      .set({ ...fields, revision: existing.revision + 1 })
      .where(
        and(
          eq(boardAgents.workspace, workspace),
          eq(boardAgents.id, existing.id),
          eq(boardAgents.createdBy, member.user.id),
          eq(boardAgents.revision, existing.revision),
          eq(boardAgents.deleted, false)
        )
      )
      .returning();
    return updated === undefined
      ? new Response(null, { status: 409 })
      : savedAgent.parse(updated);
  }
  return await getDb().transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${workspace}, 1))`
    );
    const people = await tx
      .select({ handle: boardHandles.handle })
      .from(boardHandles)
      .where(eq(boardHandles.workspace, workspace));
    const agents = await tx
      .select({ handle: boardAgents.handle })
      .from(boardAgents)
      .where(eq(boardAgents.workspace, workspace));
    const reserved = new Set([
      "agent",
      projectName().toLowerCase(),
      ...people.map((person) => person.handle),
      ...agents.map((agent) => agent.handle),
    ]);
    const [created] = await tx
      .insert(boardAgents)
      .values({
        ...fields,
        handle: claimHandle(fields.name, reserved),
        workspace,
        createdBy: member.user.id,
      })
      .returning();
    return savedAgent.parse(created);
  });
};

export const deleteAgentProfile = async (
  member: BoardAccess,
  existing: { id: string; revision: number }
) => {
  if (!mayManageAgents(member)) {
    return new Response(null, { status: 403 });
  }
  const denied = await member.revalidate();
  if (denied) {
    return denied;
  }
  const [updated] = await getDb()
    .update(boardAgents)
    .set({ deleted: true, paused: true, revision: existing.revision + 1 })
    .where(
      and(
        eq(boardAgents.workspace, member.workspace.id),
        eq(boardAgents.id, existing.id),
        eq(boardAgents.createdBy, member.user.id),
        eq(boardAgents.revision, existing.revision),
        eq(boardAgents.deleted, false)
      )
    )
    .returning({ id: boardAgents.id });
  return new Response(null, { status: updated === undefined ? 409 : 204 });
};

// A revoked owner or paused profile loses access before another model call or Board write.
export const activeAgentProfile = async (
  profile: string,
  audience: string = legacyId
) => {
  if (!nativeAgentsEnabled()) {
    return null;
  }
  const rows = await rowsFor(legacyId);
  const direct = parseDirectAgentProfile(profile);
  const matches = rows.filter((candidate) => {
    const handle = agentProfileHandle(candidate.id);
    return direct ? handle.endsWith(direct.agentKey) : handle === profile;
  });
  const row = matches.length === 1 ? matches[0] : undefined;
  return row ? await authorizedAgent(row, direct, audience) : null;
};

const authorizedAgent = async (
  row: typeof boardAgents.$inferSelect,
  direct: ReturnType<typeof parseDirectAgentProfile>,
  audience: string
) => {
  if (row.paused || row.createdBy === null) {
    return null;
  }
  const [account] = await getDb()
    .select()
    .from(user)
    .where(eq(user.id, row.createdBy));
  const access = accessPolicy(
    config.restrictedAccess,
    accessEnvSchema.parse(process.env)
  );
  if (account === undefined || !access.allows(account)) {
    return null;
  }
  const membership = await workspaceFor(account, legacyId);
  if (membership?.role !== "owner") {
    return null;
  }
  const agent = savedAgent.parse(row);
  if (direct) {
    const [creator] = await getDb()
      .select()
      .from(boardAccounts)
      .where(eq(boardAccounts.userId, row.createdBy));
    if (creator === undefined || !audience.endsWith(direct.humanKey)) {
      return null;
    }
    const owns = creator.handle === audience;
    if (
      !owns &&
      !agent.sharedWith.includes(audience) &&
      !agent.sharedWith.includes(legacyId)
    ) {
      return null;
    }
    if (owns) {
      return agent;
    }
  } else {
    if (!agent.sharedWith.includes(audience)) {
      return null;
    }
    const space =
      audience === legacyId
        ? membership
        : await workspaceFor(account, audience);
    if (space?.role !== "owner") {
      return null;
    }
  }
  // Private instructions are only for the creator's own DM. Never send
  // them to the model in a shared thread, even on the creator's turn.
  return { ...agent, instructions: "" };
};

export const nativeAuthorActive = async (profile: string | null) => {
  if (profile === null || profile === "") {
    return false;
  }
  const [account] = await getDb()
    .select({ account: user })
    .from(boardAccounts)
    .innerJoin(user, eq(user.id, boardAccounts.userId))
    .where(eq(boardAccounts.handle, profile));
  return (
    account !== undefined &&
    accessPolicy(
      config.restrictedAccess,
      accessEnvSchema.parse(process.env)
    ).allows(account.account) &&
    (await workspaceFor(account.account, legacyId)) !== null
  );
};

// EVE limits profile names to 32 characters. Resolve the scoped keys only if exactly one full identity matches.
export const nativeDirectHuman = async (key: string) => {
  const matches = await getDb()
    .select({ handle: boardAccounts.handle })
    .from(boardAccounts)
    .where(like(boardAccounts.handle, `%${key}`));
  const profile = matches.length === 1 ? matches[0]?.handle : undefined;
  return profile !== undefined && (await nativeAuthorActive(profile))
    ? profile
    : null;
};
