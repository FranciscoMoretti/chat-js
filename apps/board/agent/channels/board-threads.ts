import { boardInternalOrigin } from "../../lib/board/identity";
import { channel } from "../../lib/project";
import { boardThreads } from "../../chatjs/shared/board/thread-channel";
import { authenticateBoardWake } from "../lib/board/auth";
import { boardSession, deliveryThread } from "../lib/board/session";
import { publishBoardAnswer } from "../lib/board/publish-answer";

export default boardThreads({
  authenticate: authenticateBoardWake,
  boardId: () => JSON.stringify([boardInternalOrigin(), channel()]),
  deliveryThread,
  async publish(session, { thread, turnId, text }) {
    const scope = boardSession(session);
    if (!scope || !("thread" in scope) || scope.thread !== thread) {
      throw new Error("Invalid Board delivery.");
    }
    await publishBoardAnswer({
      sessionId: session.id,
      turnId,
      thread,
      text,
      destination: scope.kind === "workspace" ? scope.destination : undefined,
      noSync: scope.kind === "participant",
    });
  },
});
