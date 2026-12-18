import { defineHook } from "eve/hooks";
import { threadOf } from "../lib/board";
import { give } from "../lib/credentials";
import { isLocalBoardServer } from "../../lib/local-board";

// Fresh tokens in the sandbox's network policy at every turn's start.
export default defineHook({
  events: {
    async "turn.started"(_event, ctx) {
      const thread = threadOf(ctx.session);
      if (
        thread !== null &&
        thread !== "" &&
        (!isLocalBoardServer() || process.env.FACTORY_LOCAL_SANDBOX === "1")
      ) {
        await give(ctx, thread, { force: true });
      }
    },
  },
});
