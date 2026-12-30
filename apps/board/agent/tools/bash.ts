import { defineTool } from "eve/tools";
import { bash } from "eve/tools/bash";
import { refreshRepositoryCredentials } from "../lib/repository/credentials";

// eve's bash, renewing the sandbox's credentials first when they're near their end.
export default defineTool({
  ...bash,
  async *execute(input, ctx) {
    await refreshRepositoryCredentials(ctx);
    const output = await bash.execute(input, ctx);
    if (
      typeof output === "object" &&
      output !== null &&
      Symbol.asyncIterator in output
    ) {
      yield* output;
    } else {
      yield output;
    }
  },
});
