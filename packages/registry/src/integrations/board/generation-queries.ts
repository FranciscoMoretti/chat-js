import { setTimeout as wait } from "node:timers/promises";
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { SessionModel } from "@/chatjs/core/session/contracts";
import { db } from "@/lib/db/client";
import { resolveConfiguredModel } from "@/lib/eve/resolve-model";
import { authorizeBoard } from "@/lib/workspace/access";
import { readBoardThread } from "@/lib/workspace/thread";

type OutputTable = PgTable & {
  key: PgColumn;
  userId: PgColumn;
  output: PgColumn;
};

// A competing request can observe a committed claim before the provider
// returns. Wait outside a transaction and never take over a paid operation.
// Null means pending, including an interrupted process. [] is a final fallback.
const readClaim = async (
  table: OutputTable,
  key: string,
  signal: AbortSignal
) => {
  const read = async () => {
    const [row] = await db
      .select({ output: table.output })
      .from(table)
      .where(eq(table.key, key));
    return row?.output;
  };
  let output: unknown = await read();
  for (const delay of [100, 250, 500, 1000, 2000, 3000, 4000]) {
    if (output !== null || signal.aborted) {
      break;
    }
    // Bound concurrent reads while a single request owns generation.
    // oxlint-disable-next-line no-await-in-loop
    await wait(delay);
    // oxlint-disable-next-line no-await-in-loop
    output = await read();
  }
  return Response.json(output ?? []);
};

// Read fresh permissions and server-owned text before any cache lookup or generation.
export const boardGeneration = async (request: Request, rootId: string) => {
  const member = await authorizeBoard(request);
  if (member instanceof Response) {
    return member;
  }
  const result = await readBoardThread(member, rootId);
  if (result instanceof Response) {
    return result;
  }

  const { message } = result.thread;
  const generate = async (
    table: OutputTable,
    modelId: string,
    source: readonly string[],
    run: (model: SessionModel) => Promise<string[]>
  ) => {
    // Durable claim before provider access. A failed or interrupted call leaves
    // the fallback in place until the source changes, including after a restart.
    const key = createHash("sha256")
      .update(
        JSON.stringify([
          member.user.id,
          message.channel,
          message.id,
          message.revision,
          modelId,
          ...source,
        ])
      )
      .digest("hex");
    const claims = await db
      .insert(table)
      .values({ key, userId: member.user.id })
      .onConflictDoNothing()
      .returning({ key: table.key });
    if (claims.length === 0) {
      return await readClaim(table, key, request.signal);
    }
    try {
      const output = await run(await resolveConfiguredModel(modelId));
      await db.update(table).set({ output }).where(eq(table.key, key));
      return Response.json(output);
    } catch {
      await db.update(table).set({ output: [] }).where(eq(table.key, key));
      return Response.json([], { status: 503 });
    }
  };
  return { ...result, generate };
};
