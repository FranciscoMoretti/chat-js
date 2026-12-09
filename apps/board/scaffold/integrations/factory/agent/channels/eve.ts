import { vercelOidc, type AuthFn } from "eve/channels/auth";
import { factoryPrincipal, selfHostedBoard, verifyFactoryWake } from "../../lib/local-board";

const boardService: AuthFn = (request) => {
  const auth = request.headers.get("authorization");
  if (!auth?.startsWith("Bearer ") || !verifyFactoryWake(auth.slice(7))) return null;
  return { principalId: factoryPrincipal, principalType: "service", authenticator: "factory-board", attributes: {} };
};
import { defaultEveAuth, eveChannel } from "eve/channels/eve";
import { reply } from "eve/events";
import { boardReplyState, directReply, directMentionHistoryId, replyAfterDelivery } from "../lib/direct-reply";
import { start } from "eve/workflow/api";
import { publishBoardAnswer } from "../lib/publish-answer";
import { authenticatedBoardThread, wakeContext } from "../lib/board";

// Where the board's watcher reaches the agent. A message that lands during a turn steers it (eve's
// default), so a burst of replies costs no extra turns.
export default eveChannel({
  auth: selfHostedBoard ? [boardService] : [boardService, vercelOidc()],
  // The thread a wake-up names is kept on the session, where the agent's tools read it.
  onMessage(ctx) {
    const auth = defaultEveAuth(ctx);
    const board = wakeContext.safeParse(ctx.eve.clientContext).data?.board;
    return {
      auth: auth && board ? {
        ...auth,
        attributes: { ...auth.attributes, boardThread: board.thread },
      } : auth,
      // EVE preserves channel-imported history separately on each consumed delivery,
      // even when a batch shares the most recent session auth and model context.
      history: auth && board?.directMention ? [{
        id: directMentionHistoryId(auth, board.thread),
        role: "user",
        text: "Factory Board will publish your final answer to this mention.",
      }] : undefined,
      clientContext: [],
    };
  },
  events: {
    "delivery.consumed"({ data }, { session }) {
      const thread = authenticatedBoardThread(session);
      const auth = session.auth.current;
      if (thread && auth) boardReplyState.update(previous => replyAfterDelivery(previous, data, auth, thread));
    },
    async "turn.settled"({ data }, { view, session }) {
      const mode = directReply(data.turnId);
      if (data.outcome !== "completed" || !mode || mode.attached || authenticatedBoardThread(session) !== mode.thread) return;
      const text = reply(view, data.turnId)
        .filter(part => part.kind === "text" && part.phase === "reply" && !part.interrupted && typeof part.value === "string")
        .map(part => part.value).join("\n");
      if (!text.trim()) return;
      await start(publishBoardAnswer, [{ sessionId: session.id, turnId: data.turnId, thread: mode.thread, text }]);
    },
  },
});
