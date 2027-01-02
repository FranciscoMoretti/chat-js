import { z } from "zod";
import { ambientGranted } from "@/lib/board/ambient";
import { profileRequest } from "@/lib/workspace/board";
import { legacyId } from "@/lib/workspace/policy";
import { and, eq, sql } from "drizzle-orm";
import { boardOperation } from "@/chatjs/shared/board/thread-protocol";
import { boardWakeReceipt as receipt } from "@/lib/account-schema";
import { writeAnswer } from "@/lib/board/publish-text";
import { getDb } from "@/lib/db/client";
import { verifyThreadWorker } from "@/lib/local-board";
import { readBoardJson } from "@/lib/workspace/body";
import { nativeAuthorActive } from "@/lib/workspace/agent-profiles";
import { currentDestination } from "@/lib/workspace/destination";
import {
  reserveAmbientUsage,
  reserveParticipantUsage,
} from "@/lib/workspace/rate-limit";

const root = z.object({
  message: z.object({
    id: z.string(),
    deleted: z.literal(false),
    re: z.null(),
  }),
});

const canAct = async (
  {
    destination,
    participant,
    ambient,
    memberProfile,
  }: NonNullable<typeof receipt.$inferSelect.routing>,
  thread: string
) => {
  if (participant !== undefined) {
    return !ambient && !destination;
  }
  const workspace = destination?.workspace ?? legacyId;
  if (
    ambient &&
    (destination?.agentId !== undefined || !ambientGranted(workspace, thread))
  ) {
    return false;
  }
  if (!destination && !(await nativeAuthorActive(memberProfile ?? null))) {
    return false;
  }
  const account = destination ? await currentDestination(destination) : null;
  if (!ambient) {
    return true;
  }
  const profile = account?.profile ?? memberProfile;
  if (profile?.startsWith("m-") !== true) {
    return false;
  }
  // Check the thread through the originating member's own Board identity.
  const response = await profileRequest(
    workspace,
    { handle: profile },
    `/messages/${thread}?limit=1`
  );
  if (!response.ok) {
    return false;
  }
  const view = root.safeParse(await response.json());
  return view.success && view.data.message.id === thread;
};

// A readiness probe verifies the return path without creating a delivery.
export const HEAD = (request: Request) =>
  new Response(null, {
    status: verifyThreadWorker(request.headers.get("authorization"))
      ? 204
      : 401,
    headers: { "cache-control": "no-store" },
  });

// The worker can authorize a model call or answer an accepted delivery.
// Only the dispatch transaction supplies the thread and membership.
export const POST = async (request: Request) => {
  if (!verifyThreadWorker(request.headers.get("authorization"))) {
    return new Response(null, { status: 401 });
  }
  const input = boardOperation.safeParse(await readBoardJson(request, 262_144));
  if (!input.success) {
    return new Response(null, { status: 400 });
  }
  const { sessionId, operation, action } = input.data;
  const [run] = await getDb()
    .select()
    .from(receipt)
    .where(
      and(
        eq(receipt.sessionId, sessionId),
        sql`${receipt.routing}->>'operation' = ${operation}`
      )
    )
    .limit(1);
  if (run === undefined) {
    return new Response(null, { status: 425 });
  }
  if (
    !run.routing ||
    run.post === null ||
    run.outcome === "cancelled" ||
    run.outcome === "failed"
  ) {
    return new Response(null, { status: 409 });
  }
  const { destination, participant, ambient } = run.routing;
  const workspace = destination?.workspace ?? legacyId;
  if (!(await canAct(run.routing, run.thread))) {
    return new Response(null, { status: 403 });
  }
  if (action.kind === "reply") {
    await writeAnswer({
      destination,
      thread: run.thread,
      noSync: ambient ?? participant !== undefined,
      sessionId,
      turnId: operation,
      text: action.answer,
    });
  } else {
    if (run.outcome !== null) {
      return new Response(null, { status: 409 });
    }
    // A permission recheck before a tool call consumes no model budget.
    if (ambient && action.kind === "model") {
      await reserveAmbientUsage(getDb().$client, workspace, run.thread);
    }
    if (participant !== undefined && action.kind === "model") {
      await reserveParticipantUsage(getDb().$client, participant);
    }
  }
  return new Response(null, { status: 204 });
};
