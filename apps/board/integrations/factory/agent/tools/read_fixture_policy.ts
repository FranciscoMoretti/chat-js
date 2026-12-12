import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { defineTool } from "eve/tools";
import { z } from "zod";
import { isLocalBoardServer } from "../../lib/local-board";

export default defineTool({
  description: "In the loopback Factory demonstration, read the safe test repository's README.md.",
  inputSchema: z.object({}),
  async execute() {
    const fixture = process.env.FACTORY_FIXTURE_REPO;
    if (!isLocalBoardServer() || !fixture) {
      return "The local policy fixture is unavailable.";
    }
    return readFile(join(fixture, "README.md"), "utf8");
  },
});
