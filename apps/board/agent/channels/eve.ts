import { extractBearerToken, verifyVercelOidc } from "eve/channels/auth";
import type { AuthFn } from "eve/channels/auth";
import {
  boardPrincipalId,
  usesBoardServiceAuth,
  verifyBoardWake,
} from "../../lib/local-board";

import { defaultEveAuth, eveChannel } from "eve/channels/eve";
import { reply } from "eve/events";
import {
  boardReplyState,
  directReply,
  directMentionHistoryId,
  replyAfterDelivery,
} from "../lib/direct-reply";
import { publishBoardAnswer } from "../lib/publish-answer";
import {
  deliveryThread,
  privateDestination,
  boardRuntime,
  wakeContext,
} from "../lib/board";

const workerAuth: AuthFn = async (request) => {
  const token = extractBearerToken(request.headers.get("authorization"));
  if (usesBoardServiceAuth()) {
    if (!verifyBoardWake(token)) {
      return null;
    }
    return {
      principalId: boardPrincipalId,
      principalType: "service",
      authenticator: "board",
      attributes: {},
    };
  }
  const verified = await verifyVercelOidc(token);
  return verified.ok && boardRuntime(verified.sessionAuth)
    ? verified.sessionAuth
    : null;
};

// Where the board's watcher reaches the agent. A message that lands during a turn steers it (eve's
// default), so a burst of replies costs no extra turns.
export default eveChannel({
  auth: [workerAuth],
  // The thread a wake-up names is kept on the session, where the agent's tools read it.
  onMessage(ctx) {
    const auth = defaultEveAuth(ctx);
    // A stale private delivery must never fall back to a deployment-wide turn.
    const { board } = wakeContext.parse(ctx.eve.clientContext);
    return {
      auth: auth
        ? {
            ...auth,
            attributes: {
              ...auth.attributes,
              boardThread: board.thread,
              ...(board.destination && {
                boardWorkspace: board.destination.workspace,
                boardUser: board.destination.userId,
                boardMembership: board.destination.membershipId,
              }),
            },
          }
        : auth,
      // EVE preserves channel-imported history separately on each consumed delivery,
      // even when a batch shares the most recent session auth and model context.
      history:
        auth && board.directMention === true
          ? [
              {
                id: directMentionHistoryId(auth, board.thread),
                role: "user",
                text: "Board will publish your final answer to this mention.",
              },
            ]
          : undefined,
      clientContext: [],
    };
  },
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
      if (
        data.outcome !== "completed" ||
        !mode ||
        mode.attached ||
        deliveryThread(session) !== mode.thread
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
      await publishBoardAnswer({
        sessionId: session.id,
        turnId: data.turnId,
        thread: mode.thread,
        destination: privateDestination(session) ?? undefined,
        text,
      });
    },
  },
});
