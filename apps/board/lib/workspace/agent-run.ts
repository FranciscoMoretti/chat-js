import { ambientGranted } from "../board/ambient";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { boardWakeReceipt as receipt } from "@/lib/account-schema";
import { scopeFor, requestAnswer } from "./agent";
import { sendWake } from "@/lib/board/service";
import { threadRequest, wakePrompt } from "@/lib/board/wake";
import type { BoardAccess } from "./access";
import { memberActor } from "./board";
import { readBoardThread } from "./thread";
import { threadStatus } from "../../chatjs/shared/board/thread-protocol";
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

const observe = async (
  run: typeof receipt.$inferSelect,
  signal: AbortSignal
) => {
  if (run.outcome !== null) {
    return { status: run.outcome };
  }
  const { routing, sessionId, deliveryId } = run;
  if (routing === null || sessionId === null || deliveryId === null) {
    throw new Error("Missing Board delivery receipt.");
  }
  const target = {
    address: routing.address,
    sessionId,
    deliveryId,
    operation: routing.operation,
  };
  const turn = threadStatus.parse(
    await threadRequest("status", target, signal)
  );
  if (turn.status === "running") {
    return {
      status: turn.status,
      cancel: async () => {
        await threadRequest(
          "cancel",
          { ...target, turnId: turn.turnId },
          signal
        );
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

const controlFor = (status: string, edited: boolean, retryable: boolean) => {
  if (status === "running") {
    return "cancel";
  }
  if (retryable && !edited && (status === "failed" || status === "cancelled")) {
    return "retry";
  }
  return null;
};

// Never reclassify a synced sender or another agent as a workspace
// member just because an owner pressed Retry.
const canRetry = (
  member: BoardAccess,
  actor: string,
  author: string,
  thread: string,
  ambient?: true
) =>
  ambient
    ? author === actor && ambientGranted(member.workspace.id, thread)
    : !member.workspace.capabilities.watcher ||
      author.startsWith(`${actor.split("+")[0]}+m-`);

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
  const ambient = run.routing?.ambient;
  const retryable = canRetry(member, actor, post.by.actor, thread, ambient);
  const control = owns
    ? controlFor(current.status, post.editedAt !== null, retryable)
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
        memberProfile: run.routing?.memberProfile,
        text: ambient
          ? JSON.stringify({ request: post.text.slice(0, 4000) })
          : wakePrompt(post, true),
        directMention: !ambient,
        ambient,
      },
      signal
    );
  } else {
    await requestAnswer(member, post, `retry-${run.sequence}`);
  }
  return new Response(null, { status: 202 });
};
