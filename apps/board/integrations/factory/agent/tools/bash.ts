import { defineTool } from "eve/tools";
import { bash } from "eve/tools/bash";
import { authenticatedBoardThread } from "../lib/board";
import { isLocalBoardServer } from "../../lib/local-board";
import { give } from "../lib/credentials";

// eve's bash, renewing the sandbox's credentials first when they're near their end.
export default defineTool({
  ...bash,
  async *execute(input, ctx) {
    const thread = authenticatedBoardThread(ctx.session);
    if (thread && (!isLocalBoardServer() || process.env.FACTORY_LOCAL_SANDBOX === "1")) await give(ctx, thread);
    const output = await bash.execute(input, ctx);
    if (Symbol.asyncIterator in Object(output)) yield* output as AsyncIterable<never>;
    else yield output as never;
  },
});
