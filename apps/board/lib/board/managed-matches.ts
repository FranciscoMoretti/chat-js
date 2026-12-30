import type { BoardEventView, MatchView } from "@vercel/board";
import { createHash, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import type { Sql } from "postgres";
import { z } from "zod";

// The SDK owns Vercel's single registration and its retry policy. Only
// acknowledge its event after Eve has accepted (or explicitly skipped) it.
// A deployment URL separates concurrent previews sharing the same database.
export const handoff = async (
  db: Sql,
  deployment: string,
  event: BoardEventView,
  wake: () => Promise<void>
) => {
  const id = createHash("sha256")
    .update(JSON.stringify([deployment, event.cursor]))
    .digest("hex");
  await db`DELETE FROM "BoardNativeMatch" WHERE "expires" <= now()`;
  await db`INSERT INTO "BoardNativeMatch" ("deployment","id","event","expires")
    VALUES (${deployment},${id},${JSON.stringify(event)}::text::jsonb,now()+interval '90 seconds')
    ON CONFLICT DO NOTHING`;
  try {
    for (let attempt = 0; attempt < 30; attempt += 1) {
      // eslint-disable-next-line no-await-in-loop -- Keep the original delivery open until Eve accepts it.
      const rows = await db<
        { done: boolean; leased: boolean }[]
      >`SELECT "event" IS NULL AS done, "lease" IS NOT NULL AS leased
      FROM "BoardNativeMatch" WHERE "id"=${id} AND "deployment"=${deployment}`;
      const row = rows.at(0);
      if (row?.done === true) {
        return;
      }
      if (!row) {
        break;
      }
      if (!row.leased && attempt % 5 === 0) {
        // eslint-disable-next-line no-await-in-loop -- A wake can coalesce with another drain.
        await wake();
      }
      // eslint-disable-next-line no-await-in-loop -- Poll only for this event's receipt.
      await delay(500);
    }
    throw new Error("Board agent delivery was not acknowledged.");
  } finally {
    // Let the SDK retry a failed handoff immediately, even after a worker crash.
    await db`DELETE FROM "BoardNativeMatch" WHERE "id"=${id} AND "event" IS NOT NULL`;
  }
};

const receipt = z.object({
  lease: z.string().min(1),
  error: z.string().optional(),
});

// Expose only the two native match operations, never the upstream watcher
// registration. Eve owns target resolution, task claims and renewal.
export const managedMatches = async (
  db: Sql,
  deployment: string,
  path: string,
  request: Request
) => {
  if (request.method === "GET" && path === "/watchers/matches") {
    const rows = await db<
      { id: string; lease: string; event: BoardEventView }[]
    >`
      UPDATE "BoardNativeMatch" SET "lease"=${randomUUID()}
      WHERE "id" IN (SELECT "id" FROM "BoardNativeMatch"
        WHERE "deployment"=${deployment} AND "event" IS NOT NULL AND "lease" IS NULL AND "expires">now()
        ORDER BY "expires" LIMIT 10 FOR UPDATE SKIP LOCKED)
      RETURNING "id","lease","event"`;
    const matches: MatchView[] = rows.map(({ event, id, lease }) => ({
      id,
      event,
      lease,
      watcher: "named",
      attempt: 0,
      thread: event.message?.re ?? event.message?.id ?? "",
    }));
    return Response.json({ matches });
  }
  const id = /^\/watchers\/matches\/(?<id>[a-f0-9]{64})\/ack$/u.exec(path)
    ?.groups?.id;
  if (id === undefined || request.method !== "POST") {
    return new Response(null, { status: 404 });
  }
  const ack = receipt.safeParse(await request.json().catch(() => null));
  if (!ack.success) {
    return new Response(null, { status: 400 });
  }
  const accepted =
    await db`UPDATE "BoardNativeMatch" SET "event"=CASE WHEN ${ack.data.error === undefined} THEN NULL ELSE "event" END, "lease"=NULL
    WHERE "deployment"=${deployment} AND "id"=${id} AND "lease"=${ack.data.lease} AND "expires">now() RETURNING "id"`;
  return accepted.length === 1
    ? Response.json({ ok: true })
    : new Response(null, { status: 409 });
};
