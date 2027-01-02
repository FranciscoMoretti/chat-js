import { writeFile } from "node:fs/promises";
import path from "node:path";
import { resolveInfrastructure } from "../../../registry/infrastructure";
import type { Application } from "../../../registry/define-application";
import { renderModelPolicy } from "./config-builder";
import { writeAgentConfiguration } from "./agent-configuration";
import type { WebAssembly, WebConfiguration } from "./application-assembly";

export const writeWebConfiguration = async (
  { cwd, selection, app }: WebConfiguration,
  modelPicker = false
) => {
  await writeFile(path.join(cwd, "app.config.ts"), app);
  if (
    modelPicker &&
    selection.app?.kind !== "none" &&
    selection.app?.modelIds &&
    selection.app.modelIds.length > 0
  ) {
    await writeFile(
      path.join(cwd, "lib/model-policy.ts"),
      renderModelPolicy(selection.app.modelIds)
    );
  }
  await writeAgentConfiguration(cwd, selection.agent, {
    web: true,
    channelOnly: resolveInfrastructure(selection).channelOnly,
  });
};

/** Default installer for a web starter with a native EVE project at its root. */
export const webAssembly = <Id extends string>(
  product: Id,
  descriptor: Application
): { web: WebAssembly<Id> } => ({
  web: {
    product,
    async configure(input) {
      await writeWebConfiguration(input, descriptor.modelPicker);
    },
  },
});
