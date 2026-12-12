import { writeFile } from "node:fs/promises";
import path from "node:path";
import { applications } from "../../../registry/applications";
import { writeAgentConfiguration } from "./agent-configuration";
import type { Assembly } from "./application-assembly";

export const assembly: Assembly<"chat"> = {
  web: {
    product: "chat",
    async configure({ cwd, selection, app, agent }) {
      await writeFile(
        path.join(cwd, "app.config.ts"),
        `${app}\nexport const application = { dependencies: ${JSON.stringify(applications.chat.dependencies)} as const };\n`
      );
      await writeAgentConfiguration(cwd, selection.agent, agent);
    },
  },
};
