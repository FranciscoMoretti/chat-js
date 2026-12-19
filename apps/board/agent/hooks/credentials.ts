import { defineHook } from "eve/hooks";
import { authenticatedBoardThread } from "../lib/board";
import { give } from "../lib/credentials";
import { isLocalBoardServer } from "../../lib/local-board";

// Fresh tokens in the sandbox's network policy at every turn's start.
export default defineHook({
  events: {
    async "turn.started"(_event, ctx) {
      const thread = authenticatedBoardThread(ctx.session);
      if (
        thread !== undefined &&
        thread !== "" &&
        (!isLocalBoardServer() || process.env.BOARD_LOCAL_SANDBOX === "1")
      ) {
        await give(ctx, thread, { force: true });
      }
    },
  },
});
