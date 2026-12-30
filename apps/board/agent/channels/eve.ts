import { authenticateBoardWake } from "../lib/board/auth";
import { defaultEveAuth, eveChannel } from "eve/channels/eve";
import { reply } from "eve/events";
import {
  boardReplyState,
  directReply,
  directMentionHistoryId,
  replyAfterDelivery,
} from "../lib/board/direct-reply";
import { publishBoardAnswer } from "../lib/board/publish-answer";
import {
  deliveryThread,
  boardSession,
  wakeContext,
} from "../lib/board/session";

// Each delivery has its own caller. Never let a later message steer a
// running turn that already has repository or service credentials.
export default eveChannel({
  auth: [authenticateBoardWake],
  turnPolicy: "queue",
  // The thread a wake-up names is kept on the session, where the agent's tools read it.
  onMessage(ctx) {
    const auth = defaultEveAuth(ctx);
    // A stale private delivery must never fall back to a deployment-wide turn.
    const { board } = wakeContext.parse(ctx.eve.clientContext);
    return {
      turnPolicy: "queue",
      auth: auth
        ? {
            ...auth,
            attributes: {
              ...auth.attributes,
              boardThread: board.thread,
              ...(board.directMention === true && { boardDirect: "1" }),
              ...(board.participant !== undefined && {
                boardParticipant: board.participant,
              }),
              ...(board.githubSender && {
                githubSender: JSON.stringify(board.githubSender),
              }),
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
      const scope = boardSession(session);
      if (
        data.outcome !== "completed" ||
        !mode ||
        mode.attached ||
        !scope ||
        !("thread" in scope) ||
        scope.thread !== mode.thread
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
        destination: scope.kind === "workspace" ? scope.destination : undefined,
        noSync: scope.kind === "participant",
        text,
      });
    },
  },
});
