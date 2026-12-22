import path from "node:path";
import type { ApplicationId } from "../../registry/applications";

export const writeProjectFixture = async (
  root: string,
  app: ApplicationId = "chat"
) => {
  await Bun.write(
    path.join(root, "package.json"),
    JSON.stringify({ chatjs: { app } })
  );
  await Bun.write(path.join(root, "agent/agent.ts"), "export {};");
};
