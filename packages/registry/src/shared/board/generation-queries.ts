import { setTimeout as wait } from "node:timers/promises";
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { SessionModel } from "@/chatjs/core/session/contracts";
import { getDb } from "@/lib/db/client";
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
    const [row] = await getDb()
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
  return output === null
    ? new Response(null, { status: 202 })
    : Response.json(output ?? []);
};

// Read fresh permissions and server-owned text before any cache lookup or generation.
export const boardGeneration = async (request: Request, rootId: string) => {
  const member = await authorizeBoard(request);
  if (member instanceof Response) {
    return member;
  }
  if (!member.canGenerate) {
    return Response.json([]);
  }
  const result = await readBoardThread(member, rootId);
  if (result instanceof Response) {
    return result;
  }

  const { message } = result.thread;
  const revalidate = async (reply?: { id: string; revision: number }) => {
    const denied = await member.revalidate();
    if (denied) {
      return denied;
    }
    const current = await readBoardThread(member, rootId);
    if (current instanceof Response) {
      return current;
    }
    if (
      current.thread.message.revision !== message.revision ||
      (reply &&
        !current.thread.replies.some(
          (item) =>
            item.id === reply.id &&
            item.revision === reply.revision &&
            !item.deleted &&
            item.by.actor === current.agentActor
        ))
    ) {
      return new Response(null, { status: 404 });
    }
    return null;
  };
  const generate = async (
    table: OutputTable,
    modelId: string,
    source: readonly string[],
    run: (model: SessionModel) => Promise<string[]>,
    reply?: { id: string; revision: number }
  ) => {
    // Durable claim before provider access. A failed or interrupted call leaves
    // the fallback in place until the source changes, including after a restart.
    const key = createHash("sha256")
      .update(
        JSON.stringify([
          member.user.id,
          message.channel,
          member.threadKey(message.id),
          message.revision,
          modelId,
          ...source,
        ])
      )
      .digest("hex");
    const claims = await getDb()
      .insert(table)
      .values({ key, userId: member.user.id })
      .onConflictDoNothing()
      .returning({ key: table.key });
    if (claims.length === 0) {
      const cached = await readClaim(table, key, request.signal);
      return (await revalidate(reply)) ?? cached;
    }
    let output: string[] | undefined;
    try {
      output = await run(await resolveConfiguredModel(modelId));
    } catch {
      // Keep a terminal fallback for a failed provider call.
    }
    const denied = await revalidate(reply);
    if (denied) {
      return denied;
    }
    await getDb()
      .update(table)
      .set({ output: output ?? [] })
      .where(eq(table.key, key));
    return Response.json(output ?? [], { status: output ? 200 : 503 });
  };
  return { ...result, generate };
};
