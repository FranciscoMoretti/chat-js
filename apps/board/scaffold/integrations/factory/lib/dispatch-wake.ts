import type { PendingQuery, Sql } from "postgres";
export type AgentMessage = { thread: string; key: string; text: string; directMention?: boolean };
export type Deliver = (message: AgentMessage, signal: AbortSignal) => Promise<void>;

const attemptTimeoutMs = 30_000;

export const dispatchBoardWake = (
  database: () => Sql,
  board: string,
  deliver: Deliver,
): Deliver => async (message, deadline) => {
  const expires = Date.now() + attemptTimeoutMs;
  const failed = new AbortController();
  const signal = AbortSignal.any([deadline, AbortSignal.timeout(attemptTimeoutMs), failed.signal]);
  signal.throwIfAborted();
  const pool = database();
  const interrupted = Promise.withResolvers<never>();
  let pending: { cancel(): void } | undefined;
  const abort = () => {
    // postgres.js sends a PostgreSQL CancelRequest for the active statement.
    // The server timeouts below also apply if the cancellation packet is lost.
    if (pending) void Promise.resolve(pending.cancel()).catch(() => {});
    interrupted.reject(signal.reason);
  };
  signal.addEventListener("abort", abort, { once: true });
  const execute = async <T extends readonly object[]>(query: PendingQuery<T>) => {
    signal.throwIfAborted();
    pending = query;
    try {
      return await query;
    } finally {
      pending = undefined;
    }
  };

  try {
    const transaction = pool.begin(async (tx) => {
      // A queued begin can acquire a connection after the caller's deadline.
      // Throw before taking any lock or creating a receipt in that case.
      signal.throwIfAborted();
      const remaining = String(Math.max(1, expires - Date.now()));
      await execute(tx`select
        set_config('statement_timeout', ${remaining}, true),
        set_config('idle_in_transaction_session_timeout', ${remaining}, true),
        set_config('lock_timeout', '10s', true),
        case when current_setting('transaction_timeout', true) is not null
          then set_config('transaction_timeout', ${remaining}, true) end`);
      const lock = JSON.stringify(["factory-wake", board, message.thread]);
      await execute(tx`select pg_advisory_xact_lock(hashtextextended(${lock}, 0))`);
      const claimed = await execute(tx`
        insert into "FactoryWakeReceipt" ("board", "thread", "cursor")
        values (${board}, ${message.thread}, ${message.key})
        on conflict do nothing returning "cursor"
      `);
      signal.throwIfAborted();
      // Reject inside the transaction too, so a stalled remote delivery rolls back.
      if (claimed.length > 0) await Promise.race([deliver(message, signal), interrupted.promise]);
      signal.throwIfAborted();
    });
    await Promise.race([transaction, interrupted.promise]);
  } catch (error) {
    // A server-side timeout can close the session during HTTP delivery.
    failed.abort(error);
    throw error;
  } finally {
    signal.removeEventListener("abort", abort);
  }
};
