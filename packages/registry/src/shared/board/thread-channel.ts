import { defineChannel, POST } from "eve/channels";
import { z } from "zod";
import type { SessionStreamEvent } from "eve/client";
import {
  operationKey,
  threadAddress,
  threadIdentity,
  threadPath,
  threadReceipt,
  wakeContext,
} from "./thread-protocol";
import type { AuthFn } from "eve/channels/auth";
import type { DynamicModelContext } from "eve";

import { reply } from "eve/events";
import {
  boardReplyState,
  directReply,
  directMentionHistoryId,
  replyAfterDelivery,
} from "./direct-reply";

const observedTurn = async (
  delivery: string,
  marker: string,
  events: AsyncIterable<SessionStreamEvent>
) => {
  let turnId: string | undefined;
  let ignored = false;
  let stopped = false;
  for await (const event of events) {
    if (turnId === undefined) {
      if (
        event.type === "delivery.consumed" &&
        (event.data.deliveryId === delivery ||
          event.data.history?.some((entry) => entry.id === marker) === true)
      ) {
        ({ turnId } = event.data);
      } else if (
        event.type === "delivery.settled" &&
        event.data.deliveryId === delivery &&
        event.data.outcome === "ignored"
      ) {
        // A replay can have a fresh delivery ID. Keep looking for its original marker.
        ignored = true;
      }
      continue;
    }
    // A provider abort can also settle as cancelled. Only count a stop
    // command between this delivery and the corresponding turn settlement.
    if (
      event.type === "delivery.admitted" &&
      event.data.source !== undefined &&
      "control" in event.data.source &&
      event.data.source.control === "cancel"
    ) {
      stopped = true;
    }
    if (event.type === "turn.settled" && event.data.turnId === turnId) {
      const { outcome } = event.data;
      return {
        status:
          outcome === "cancelled" && !stopped ? ("failed" as const) : outcome,
      };
    }
  }
  if (turnId !== undefined) {
    return { status: "running" as const, turnId };
  }
  return { status: ignored ? ("failed" as const) : ("starting" as const) };
};

const incoming = wakeContext.extend({
  key: z.string().min(1),
  text: z.string().min(1),
});
const cancel = threadReceipt.extend({ turnId: z.string().min(1) });

const controls = (
  authenticateBoardWake: AuthFn,
  operation: "status" | "cancel"
) =>
  POST(`${threadPath}/${operation}`, async (request, { resolveSession }) => {
    const auth = await authenticateBoardWake(request);
    if (!auth) {
      return new Response(null, { status: 401 });
    }
    const input = (operation === "cancel" ? cancel : threadReceipt).safeParse(
      await request.json().catch(() => null)
    );
    if (!input.success) {
      return new Response(null, { status: 400 });
    }
    const { address, sessionId, deliveryId } = input.data;
    // Only look up addresses within this channel. A stale receipt may never
    // cancel a replacement session or a later turn at the same address.
    const session = await resolveSession(address);
    if (!session || session.id !== sessionId) {
      return new Response(null, { status: 409 });
    }
    const events = session.stream({ follow: false, signal: request.signal });
    const scoped = threadIdentity(auth, address);
    const marker = directMentionHistoryId(
      scoped,
      address,
      input.data.operation
    );
    const turn = await observedTurn(deliveryId, marker, events);
    if ("turnId" in input.data) {
      if (turn.status !== "running" || turn.turnId !== input.data.turnId) {
        return new Response(null, { status: 409 });
      }
      await session.cancel({ auth: scoped, turnId: turn.turnId });
    }
    return Response.json(turn);
  });

type ThreadSession = Pick<
  DynamicModelContext["session"],
  "id" | "auth" | "parent"
>;

// Only an authenticated Board server can opt a member's thread into
// ambient delivery. A missing directMention is never an opt-in.
export const acceptDelivery = (
  board: z.infer<typeof wakeContext>["board"],
  connected: boolean
) => {
  if (!connected) {
    return !board.ambient;
  }
  if (board.githubSender || board.destination?.agentId !== undefined) {
    return false;
  }
  return board.ambient
    ? board.directMention === false && board.participant === undefined
    : board.directMention === true;
};

export const boardThreads = ({
  authenticate: authenticateBoardWake,
  boardId,
  deliveryThread,
  publish,
  checkCallback,
}: {
  authenticate: AuthFn;
  boardId: () => string;
  deliveryThread: (session: ThreadSession) => string | undefined;
  publish: (
    session: ThreadSession,
    answer: { turnId: string; operation: string; thread: string; text: string }
  ) => Promise<void>;
  checkCallback?: (signal: AbortSignal) => Promise<boolean>;
}) =>
  defineChannel({
    turnPolicy: "queue",
    routes: [
      ...(checkCallback
        ? [
            POST(`${threadPath}/ready`, async (request) => {
              if (!(await authenticateBoardWake(request))) {
                return new Response(null, { status: 401 });
              }
              const ready = await checkCallback(request.signal).catch(
                () => false
              );
              return new Response(null, { status: ready ? 204 : 503 });
            }),
          ]
        : []),
      POST(`${threadPath}/send`, async (request, { from }) => {
        const caller = await authenticateBoardWake(request);
        if (!caller) {
          return new Response(null, { status: 401 });
        }
        const input = incoming.safeParse(
          await request.json().catch(() => null)
        );
        if (!input.success) {
          return new Response(null, { status: 400 });
        }
        const { board, key, text } = input.data;
        if (!acceptDelivery(board, checkCallback !== undefined)) {
          return new Response(null, { status: 403 });
        }
        const address = threadAddress(board, boardId());
        const operation = operationKey(address, key);
        const auth = {
          ...threadIdentity(caller, address),
          attributes: {
            ...caller.attributes,
            boardThread: board.thread,
            boardOperation: operation,
            boardAddress: address,
            ...(board.directMention === true && { boardDirect: "1" }),
            ...(board.ambient && { boardAmbient: "1" }),
            ...(board.participant !== undefined && {
              boardParticipant: board.participant,
            }),
            ...(board.githubSender && {
              githubSender: JSON.stringify(board.githubSender),
            }),
            ...(board.destination && {
              boardWorkspace: board.destination.workspace,
              ...(board.destination.agentId !== undefined && {
                boardAgentId: board.destination.agentId,
              }),
              boardUser: board.destination.userId,
              boardMembership: board.destination.membershipId,
            }),
          },
        };
        const { sessionId, deliveryId } = await from(address).send(text, {
          auth,
          idempotencyKey: operation,
          history:
            board.directMention === true || board.ambient
              ? [
                  {
                    id: directMentionHistoryId(auth, address, operation),
                    role: "user",
                    text: board.ambient
                      ? "This thread accepts optional replies."
                      : "Board will publish your final answer to this mention.",
                  },
                ]
              : undefined,
        });
        return Response.json(
          { address, sessionId, deliveryId, operation },
          { status: 202 }
        );
      }),
      controls(authenticateBoardWake, "status"),
      controls(authenticateBoardWake, "cancel"),
    ],
    events: {
      "delivery.consumed"({ data }, { session }) {
        const thread = deliveryThread(session);
        const auth = session.auth.current;
        if (thread !== undefined && auth) {
          boardReplyState.update((previous) =>
            replyAfterDelivery(previous, data, auth, thread)
          );
        }
      },
      async "turn.settled"({ data }, { view, session }) {
        const mode = directReply(data.turnId);
        const thread = deliveryThread(session);
        if (
          data.outcome !== "completed" ||
          !mode ||
          mode.attached ||
          thread !== mode.thread
        ) {
          return;
        }
        const text = reply(view, data.turnId)
          .flatMap((part) =>
            part.kind === "text" &&
            part.phase === "reply" &&
            !part.interrupted &&
            typeof part.value === "string"
              ? [part.value]
              : []
          )
          .join("\n");
        if (!text.trim()) {
          return;
        }
        await publish(session, {
          turnId: data.turnId,
          operation: mode.operation,
          thread,
          text,
        });
      },
    },
  });
