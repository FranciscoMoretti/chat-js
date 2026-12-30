import { and, desc, eq, isNotNull } from "drizzle-orm";
import { Client } from "eve/client";
import type { SessionStreamEvent } from "eve/client";
import { getDb } from "@/lib/db/client";
import { boardWakeReceipt as receipt } from "@/lib/account-schema";
import { scopeFor, requestAnswer } from "./agent";
import { sendWake } from "@/lib/board/service";
import { wakeConnection, wakePrompt } from "@/lib/board/wake";
import type { BoardAccess } from "./access";
import { memberActor } from "./board";
import { readBoardThread } from "./thread";
import { boardRun } from "./run";
import type { RunCommand } from "./run";

const latestRun = async (thread: string, workspace: string) => {
  const runs = await getDb()
    .select()
    .from(receipt)
    .where(
      and(
        eq(receipt.board, scopeFor(workspace)),
        eq(receipt.thread, thread),
        isNotNull(receipt.post)
      )
    )
    .orderBy(desc(receipt.sequence))
    .limit(1);
  return runs.at(0);
};

const observedTurn = (
  delivery: string,
  events: readonly SessionStreamEvent[]
) => {
  const consumed = events.find(
    (event) =>
      event.type === "delivery.consumed" && event.data.deliveryId === delivery
  );
  if (consumed?.type !== "delivery.consumed") {
    const ignored = events.some(
      (event) =>
        event.type === "delivery.settled" &&
        event.data.deliveryId === delivery &&
        event.data.outcome === "ignored"
    );
    return { status: ignored ? ("failed" as const) : ("starting" as const) };
  }
  const { turnId } = consumed.data;
  const settled = events.find(
    (event) => event.type === "turn.settled" && event.data.turnId === turnId
  );
  if (settled?.type === "turn.settled") {
    // EVE can also settle a provider-aborted turn as cancelled. Only a
    // cancellation command in this turn means a person stopped it.
    if (settled.data.outcome === "cancelled") {
      const stopped = events
        .slice(events.indexOf(consumed), events.indexOf(settled) + 1)
        .some(
          (event) =>
            event.type === "delivery.admitted" &&
            event.data.source !== undefined &&
            "control" in event.data.source &&
            event.data.source.control === "cancel"
        );
      return { status: stopped ? ("cancelled" as const) : ("failed" as const) };
    }
    return { status: settled.data.outcome };
  }
  return { status: "running" as const, turnId };
};

const observe = async (
  run: typeof receipt.$inferSelect,
  signal: AbortSignal
) => {
  if (run.outcome !== null) {
    return { status: run.outcome };
  }
  if (run.sessionId === null || run.deliveryId === null) {
    throw new Error("Missing EVE receipt.");
  }
  const client = new Client(await wakeConnection());
  const session = client.sessions.attach(run.sessionId);
  const { events } = await session.snapshot({ signal });
  const turn = observedTurn(run.deliveryId, events);
  if (turn.status === "running") {
    return {
      status: turn.status,
      cancel: async () => {
        await session.cancel({ turnId: turn.turnId, signal });
      },
    };
  }
  if (turn.status !== "starting") {
    await getDb()
      .update(receipt)
      .set({ outcome: turn.status })
      .where(
        and(
          eq(receipt.board, run.board),
          eq(receipt.thread, run.thread),
          eq(receipt.cursor, run.cursor)
        )
      );
  }
  return { status: turn.status };
};

const controlFor = (status: string, edited: boolean) => {
  if (status === "running") {
    return "cancel";
  }
  if (!edited && (status === "failed" || status === "cancelled")) {
    return "retry";
  }
  return null;
};

export const agentRun = async (
  member: BoardAccess,
  thread: string,
  command?: RunCommand
): Promise<Response> => {
  const access = await readBoardThread(member, thread);
  if (access instanceof Response) {
    return access;
  }
  const run = await latestRun(thread, member.workspace.id);
  const post =
    run &&
    [access.thread.message, ...access.thread.replies].find(
      (message) => message.id === run.post
    );
  if (!run || !post || post.deleted) {
    return command ? new Response(null, { status: 404 }) : Response.json(null);
  }
  const actor = await memberActor(member);
  const owns = member.role === "owner" || post.by.actor === actor;
  const signal = AbortSignal.timeout(15_000);
  const current = await observe(run, signal);
  // Never reclassify a synced sender or another agent as a workspace
  // member just because an owner pressed Retry.
  const retryable =
    !member.workspace.capabilities.watcher ||
    post.by.actor.startsWith(`${actor.split("+")[0]}+m-`);
  const control =
    owns && (current.status === "running" || retryable)
      ? controlFor(current.status, post.editedAt !== null)
      : null;
  if (!command) {
    return Response.json(
      boardRun.parse({
        sequence: run.sequence,
        post: post.id,
        status: current.status,
        control,
      }),
      { headers: { "cache-control": "private, no-store" } }
    );
  }
  if (!owns) {
    return new Response(null, { status: 403 });
  }
  if (command.sequence !== run.sequence || command.action !== control) {
    return new Response(null, { status: 409 });
  }
  const denied = await member.revalidate();
  if (denied) {
    return denied;
  }
  if (command.action === "cancel") {
    if (!current.cancel) {
      return new Response(null, { status: 409 });
    }
    await current.cancel();
  } else if (member.workspace.capabilities.watcher) {
    // One new delivery per failed attempt. Concurrent clicks share the dispatch lease, receipt and EVE idempotency key.
    await sendWake(
      {
        thread,
        post: post.id,
        key: `retry-${run.sequence}`,
        text: wakePrompt(post, true),
        directMention: true,
      },
      signal
    );
  } else {
    await requestAnswer(member, post, `retry-${run.sequence}`);
  }
  return new Response(null, { status: 202 });
};
