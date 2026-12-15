import { pluginItems } from "./src/plugins/catalog";
import type { Application } from "./define-application";
import type { AgentConfiguration } from "./agent-configuration";
import { z } from "zod";
import { boardApplication } from "../../apps/board/application.mts";
import { chatApplication } from "../../apps/chat/application.mts";
import { noneApplication } from "../agent/application.mts";

export const applications = {
  chat: chatApplication,
  board: boardApplication,
  none: noneApplication,
} as const;

const [first, ...rest] = Object.values(applications);
export const appSelectionSchema = z.discriminatedUnion("kind", [
  first.selection,
  ...rest.map(({ selection }) => selection),
]);
export type ApplicationId = keyof typeof applications;
export type WebApplicationId = {
  [K in ApplicationId]: (typeof applications)[K]["web"] extends true
    ? K
    : never;
}[ApplicationId];

export const applicationIds = appSelectionSchema.options.map(
  (option) => option.shape.kind.value
);

export const webApplicationIds = applicationIds.filter(
  (id): id is WebApplicationId => applications[id].web
);

export const approvalIssue = (
  app: ApplicationId,
  agent?: AgentConfiguration
) =>
  agent && !applications[app].interactiveApproval && agent.approval !== "never"
    ? `${applications[app].label} runs unattended and cannot prompt for tool approval. Select the never approval policy.`
    : undefined;

export const pluginHost = (app: Application) => ({
  conversation: app.plugins?.host === "conversation",
  defaults: app.plugins?.defaults ?? [],
});

export const hasAppPlugins = (app: Application) => app.plugins !== undefined;

export const pluginIssue = (
  app: Application,
  { id, requiresHost = "conversation" }: { id: string; requiresHost?: string }
) =>
  app.plugins?.host === requiresHost
    ? undefined
    : `Plugin ${id} requires the ${requiresHost} host, unavailable in ${app.label}.`;

// Third-party descriptors become available only after resolution.
export const requestedPluginIssue = (app: Application, source: string) => {
  const id = source.replace(/^@chatjs\//u, "");
  const plugin = pluginItems.find((item) => item.name === id);
  return !plugin && app.plugins && !source.startsWith("@chatjs/")
    ? undefined
    : pluginIssue(app, { id, requiresHost: plugin?.meta.chatjs.requiresHost });
};
