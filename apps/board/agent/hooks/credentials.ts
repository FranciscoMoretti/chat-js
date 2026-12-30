import { defineHook } from "eve/hooks";
import { refreshRepositoryCredentials } from "../lib/repository/credentials";

// Fresh tokens in the sandbox's network policy at every turn's start.
export default defineHook({
  events: {
    async "turn.started"(_event, ctx) {
      await refreshRepositoryCredentials(ctx, { force: true });
    },
  },
});
