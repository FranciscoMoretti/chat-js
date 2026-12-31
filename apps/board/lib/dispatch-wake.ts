import type { GitHubSender } from "./board/trigger.ts";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { escapeLiteral } from "pg";
import type { Sql } from "postgres";

export interface Destination {
  workspace: string;
  userId: string;
  membershipId: string;
  agentId?: string;
}

export interface AgentMessage {
  destination?: Destination;
  thread: string;
  key: string;
  text: string;
  directMention?: boolean;
  ambient?: true;
  participant?: string;
  memberProfile?: string;
  githubSender?: GitHubSender;
  post?: string;
}
interface Receipt {
  operation: string;
  address: string;
  sessionId: string;
  deliveryId: string;
}
export type Deliver = (
  message: AgentMessage,
  signal: AbortSignal
) => Promise<void> | Promise<Receipt | null>;

const attemptTimeoutMs = 30_000;
// Allow time for an on-time owner to write its receipt before a replacement can start.
const leaseMs = 45_000;

export const dispatchBoardWake =
  (database: () => Sql, board: string, deliver: Deliver): Deliver =>
  async (message, deadline) => {
    const expires = Date.now() + attemptTimeoutMs;
    const signal = AbortSignal.any([
      deadline,
      AbortSignal.timeout(attemptTimeoutMs),
    ]);
    const checkDeadline = () => {
      signal.throwIfAborted();
      if (Date.now() >= expires) {
        throw new DOMException("Board dispatch timed out", "TimeoutError");
      }
    };
    checkDeadline();
    const pool = database();
    const owner = escapeLiteral(randomUUID());
    const scope = escapeLiteral(board);
    const thread = escapeLiteral(message.thread);
    const cursor = escapeLiteral(message.key);
    const lease = `"board" = ${scope} AND "thread" = ${thread}`;
    const ownsLease = `${lease} AND "owner" = ${owner}`;
    const receipt = `SELECT 1 FROM "BoardWakeReceipt" WHERE ${lease} AND "cursor" = ${cursor}`;
    const release = `DELETE FROM "BoardWakeLease" WHERE ${ownsLease} RETURNING "board", "thread"`;

    const interrupted = Promise.withResolvers<never>();
    let pending: { cancel: () => Promise<void> | void } | undefined;
    const abort = () => {
      // Removes a queued query, or sends PostgreSQL a cancellation for one already executing.
      if (pending) {
        Promise.resolve(pending.cancel()).catch(() => {
          // Cancellation may race completion of the database request.
        });
      }
      interrupted.reject(signal.reason);
    };
    signal.addEventListener("abort", abort, { once: true });

    const hasRows = async (statement: string) => {
      checkDeadline();
      const remaining = Math.max(1, expires - Date.now());
      // PostgreSQL executes this whole simple-protocol batch in one implicit transaction.
      // SET LOCAL is effective before the data statement and resets automatically afterwards.
      // Every dynamic text value in these statements uses the pg driver's escapeLiteral above.
      const query = pool
        .unsafe(`SET LOCAL statement_timeout = '${remaining}ms';
      SET LOCAL lock_timeout = '10s'; ${statement}`)
        .simple();
      pending = query;
      try {
        const results = await query;
        const rows: unknown = results.at(-1);
        if (!Array.isArray(rows)) {
          throw new TypeError("Invalid PostgreSQL dispatch result");
        }
        return rows.length > 0;
      } finally {
        pending = undefined;
      }
    };

    const send = async () => {
      if (await hasRows(receipt)) {
        return;
      }
      const claim = `INSERT INTO "BoardWakeLease" ("board", "thread", "owner", "expiresAt")
      VALUES (${scope}, ${thread}, ${owner}, clock_timestamp() + interval '${leaseMs} milliseconds')
      ON CONFLICT ("board", "thread") DO UPDATE SET
        "owner" = EXCLUDED."owner", "expiresAt" = EXCLUDED."expiresAt"
      WHERE "BoardWakeLease"."expiresAt" <= clock_timestamp() RETURNING 1`;
      // eslint-disable-next-line no-await-in-loop -- Wait for the current lease owner to finish.
      while (!(await hasRows(claim))) {
        // eslint-disable-next-line no-await-in-loop -- Space out lease checks.
        await delay(200, undefined, { signal });
      }
      try {
        let accepted: Receipt | undefined;
        // A previous owner may have committed while this event waited for the lease.
        if (!(await hasRows(receipt))) {
          checkDeadline();
          const result = await Promise.race([
            deliver(message, signal),
            interrupted.promise,
          ]);
          accepted = result ?? undefined;
        }
        const tracked =
          (message.directMention === true || message.ambient === true) &&
          message.post !== undefined &&
          accepted
            ? [
                message.post,
                accepted.sessionId,
                accepted.deliveryId,
                JSON.stringify({
                  operation: accepted.operation,
                  ambient: message.ambient,
                  address: accepted.address,
                  destination: message.destination,
                  participant: message.participant,
                  memberProfile: message.memberProfile,
                }),
              ]
                .map(escapeLiteral)
                .join(", ")
            : "NULL, NULL, NULL, NULL";
        const completed =
          await hasRows(`WITH released AS (${release}), accepted AS (
        INSERT INTO "BoardWakeReceipt" ("board", "thread", "cursor", "post", "sessionId", "deliveryId", "routing")
        SELECT "board", "thread", ${cursor}, ${tracked} FROM released ON CONFLICT DO NOTHING
      ) SELECT 1 FROM released`);
        if (!completed) {
          throw new Error("Board dispatch lease was reclaimed");
        }
      } catch (error) {
        // On timeout or loss of connectivity a replacement can reclaim the expired lease.
        if (!signal.aborted) {
          await hasRows(release).catch(() => false);
        }
        throw error;
      }
    };
    try {
      await Promise.race([send(), interrupted.promise]);
    } finally {
      signal.removeEventListener("abort", abort);
    }
  };
