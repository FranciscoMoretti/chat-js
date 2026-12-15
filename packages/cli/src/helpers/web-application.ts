import { writeFile } from "node:fs/promises";
import path from "node:path";
import type { Application } from "../../../registry/define-application";
import { writeAgentConfiguration } from "./agent-configuration";
import type { WebAssembly } from "./application-assembly";

/** Default installer for a web starter with a native EVE project at its root. */
export const webAssembly = <Id extends string>(
  product: Id,
  descriptor: Application
): { web: WebAssembly<Id> } => ({
  web: {
    product,
    async configure({ cwd, selection, app, agent }) {
      await writeFile(
        path.join(cwd, "app.config.ts"),
        `${app}\nexport const application = { dependencies: ${JSON.stringify(descriptor.dependencies ?? [])} as const };\n`
      );
      await writeAgentConfiguration(
        cwd,
        selection.agent,
        agent,
        false,
        descriptor.modelPicker
      );
    },
  },
});
