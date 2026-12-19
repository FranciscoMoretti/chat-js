import { requiredPluginHost } from "./plugin-entry";
import type { PluginDefinition } from "./metadata";
import { pluginItems } from "./src/plugins/catalog";
import type { Application } from "./define-application";
import type { AgentConfiguration } from "./agent-configuration";
import { z } from "zod";
import { webApplications } from "./applications.generated";
import { noneApplication } from "../agent/application.mts";

export const applications = {
  ...webApplications,
  none: noneApplication,
} as const;

const [first, ...rest] = Object.values(applications);
export const appSelectionSchema = z.discriminatedUnion("kind", [
  first.selection,
  ...rest.map(({ selection }) => selection),
]);
export type ApplicationId = keyof typeof applications;
export type WebApplicationId = keyof typeof webApplications;

export const applicationIds = appSelectionSchema.options.map(
  (option) => option.shape.kind.value
);

export const webApplicationIds = applicationIds.filter(
  (id): id is WebApplicationId => applications[id].web
);

export const approvalIssue = (app: ApplicationId, agent?: AgentConfiguration) =>
  agent && !applications[app].interactiveApproval && agent.approval !== "never"
    ? `${applications[app].label} runs unattended and cannot prompt for tool approval. Select the never approval policy.`
    : undefined;

export const pluginHost = (app: Application) => ({
  conversation: app.plugins?.host === "conversation",
  defaults: app.plugins?.defaults ?? [],
});

export const supportsDesktop = (app: Application) =>
  app.plugins?.capabilities?.includes("desktop") === true;

export const hasAppPlugins = (app: Application) => app.plugins !== undefined;

export const pluginIssue = (
  app: Application,
  plugin: Pick<PluginDefinition, "id" | "requiresHost" | "requiresCapabilities">
) => {
  const host = requiredPluginHost(plugin);
  if (host !== undefined && app.plugins?.host !== host) {
    return `Plugin ${plugin.id} requires the ${host} host, unavailable in ${app.label}.`;
  }
  const missing = plugin.requiresCapabilities?.find(
    (name) => app.plugins?.capabilities?.includes(name) !== true
  );
  return missing === undefined
    ? undefined
    : `Plugin ${plugin.id} requires the ${missing} capability, unavailable in ${app.label}.`;
};

// In-memory starter selection uses the authored concrete descriptors.
export const pluginItemFor = (app: Application, id: string) =>
  pluginItems.find(
    ({ meta }) =>
      meta.chatjs.id === id && pluginIssue(app, meta.chatjs) === undefined
  );

// Third-party descriptors become available only after resolution.
export const requestedPluginIssue = (app: Application, source: string) => {
  const id = source.replace(/^@chatjs\//u, "");
  const plugin =
    pluginItemFor(app, id) ??
    pluginItems.find((item) => item.name === id || item.meta.chatjs.id === id);
  return !plugin && app.plugins && !source.startsWith("@chatjs/")
    ? undefined
    : pluginIssue(app, plugin?.meta.chatjs ?? { id });
};
