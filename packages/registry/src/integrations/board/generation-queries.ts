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
      const [existing] = await db
        .select({ output: table.output })
        .from(table)
        .where(eq(table.key, key));
      return Response.json(existing?.output ?? []);
    }
    try {
      const output = await run(await resolveConfiguredModel(modelId));
      await db.update(table).set({ output }).where(eq(table.key, key));
      return Response.json(output);
    } catch {
      return Response.json([], { status: 503 });
    }
  };
  return { ...result, generate };
};
