import { APIError } from "better-auth/api";
import { createModuleLogger } from "../logger";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../db/client";
import { account } from "../db/auth-schema";
import { getAuth } from "../auth";
import { projectName } from "../project";
import { claimHandle } from "./handles";
import { boardAgents } from "./schema";
import { boardHandles } from "../account-schema";

const logger = createModuleLogger("board.handles");

const vercelName = async (userId: string, headers: Headers) => {
  const rows = await getDb()
    .select({ id: account.id, subject: account.accountId })
    .from(account)
    .where(and(eq(account.userId, userId), eq(account.providerId, "vercel")));
  const linked = rows.at(0);
  if (!linked) {
    return null;
  }
  // Better Auth checks the session owns the linked account. An expired provider
  // session must not block workspace access.
  const info = await getAuth()
    .api.accountInfo({ headers, query: { accountId: linked.id } })
    .catch((error: unknown) => {
      const code = error instanceof APIError ? error.body?.code : undefined;
      if (
        code !== "INVALID_TOKEN" &&
        code !== "ACCESS_TOKEN_NOT_FOUND" &&
        code !== "FAILED_TO_REFRESH_ACCESS_TOKEN" &&
        code !== "ACCOUNT_NOT_FOUND"
      ) {
        // Never log provider responses, tokens or session headers.
        logger.warn(
          { status: error instanceof APIError ? error.statusCode : undefined },
          "Vercel account lookup failed. Using the Board profile name."
        );
      }
      return null;
    });
  const profile = z
    .object({
      data: z.object({
        sub: z.literal(linked.subject),
        preferred_username: z.string().trim().min(1),
      }),
    })
    .safeParse(info);
  return profile.data?.data.preferred_username ?? null;
};

interface Person {
  id: string;
  name: string;
}

// Serialize first visits with upgrades of existing directories. The original
// deployment has no organization row, so use a workspace-scoped advisory lock.
export const reserveHandles = async (workspace: string, people: Person[]) => {
  if (!people.length) {
    return new Map<string, string>();
  }
  return await getDb().transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${workspace}, 1))`
    );
    const rows = await tx
      .select()
      .from(boardHandles)
      .where(eq(boardHandles.workspace, workspace));
    const names = new Map(rows.map((row) => [row.userId, row.handle]));
    const agents = await tx
      .select({ handle: boardAgents.handle })
      .from(boardAgents)
      .where(eq(boardAgents.workspace, workspace));
    const taken = new Set([
      "agent",
      projectName().toLowerCase(),
      ...names.values(),
      ...agents.map((agent) => agent.handle),
    ]);
    const additions = people
      .filter((person) => !names.has(person.id))
      .map(({ id, name }) => {
        const handle = claimHandle(name, taken);
        names.set(id, handle);
        return { workspace, userId: id, handle };
      });
    if (additions.length) {
      await tx.insert(boardHandles).values(additions);
    }
    return names;
  });
};

export const claimWorkspaceHandle = async (
  workspace: string,
  person: Person,
  headers: Headers
) => {
  const existing = await getDb()
    .select({ handle: boardHandles.handle })
    .from(boardHandles)
    .where(
      and(
        eq(boardHandles.userId, person.id),
        eq(boardHandles.workspace, workspace)
      )
    );
  if (existing.length) {
    return;
  }
  // Never wait for an identity provider while holding a database lock.
  const name = (await vercelName(person.id, headers)) ?? person.name;
  await reserveHandles(workspace, [{ id: person.id, name }]);
};
