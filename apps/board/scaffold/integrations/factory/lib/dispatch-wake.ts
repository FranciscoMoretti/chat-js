import { sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
export type AgentMessage = { thread: string; key: string; text: string; directMention?: boolean };
export type Deliver = (message: AgentMessage, signal: AbortSignal) => Promise<void>;

const attemptTimeoutMs = 30_000;

export const dispatchBoardWake = (
  database: () => Pick<PostgresJsDatabase, "transaction">,
  board: string,
  deliver: Deliver,
): Deliver => async (message: AgentMessage, deadline: AbortSignal) => {
  const signal = AbortSignal.any([deadline, AbortSignal.timeout(attemptTimeoutMs)]);
  await database().transaction(async (tx) => {
    signal.throwIfAborted();
    // Bound queueing behind another instance processing this thread.
    await tx.execute(sql`set local lock_timeout = '10s'`);
    const lock = JSON.stringify(["factory-wake", board, message.thread]);
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${lock}, 0))`);
    signal.throwIfAborted();
    // The row becomes visible only once the remote EVE has accepted the cursor.
    const claimed = await tx.execute(sql`
      insert into "FactoryWakeReceipt" ("board", "thread", "cursor")
      values (${board}, ${message.thread}, ${message.key})
      on conflict do nothing returning "cursor"
    `);
    if (claimed.length > 0) await deliver(message, signal);
  });
};
