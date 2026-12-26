import { writeFile } from "node:fs/promises";
import path from "node:path";
import type { Application } from "../../../registry/define-application";
import { writeAgentConfiguration } from "./agent-configuration";
import type { WebAssembly, WebConfiguration } from "./application-assembly";

export const writeWebConfiguration = async (
  { cwd, selection, app, agent }: WebConfiguration,
  descriptor: Application,
  application = `export const application = { dependencies: ${JSON.stringify(descriptor.dependencies ?? [])} as const };`,
  fallbackModel?: string
) => {
  await writeFile(path.join(cwd, "app.config.ts"), `${app}\n${application}\n`);
  const options =
    fallbackModel !== undefined && selection.agent?.model === undefined
      ? { ...selection.agent, model: fallbackModel }
      : selection.agent;
  await writeAgentConfiguration(cwd, options, {
    aiSource: agent,
    modelPicker: descriptor.modelPicker,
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
      await writeWebConfiguration(input, descriptor);
    },
  },
});
