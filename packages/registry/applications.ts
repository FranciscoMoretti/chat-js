import type { Application, PluginHost } from "./define-application";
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

export const pluginHost = (app: Application): Required<PluginHost> => ({
  conversation: app.plugins?.conversation ?? false,
  mounts: app.plugins?.mounts ?? [],
  defaults: app.plugins?.defaults ?? [],
});

export const hasAppPlugins = (app: Application) => {
  const { conversation, mounts } = pluginHost(app);
  return conversation || mounts.length > 0;
};

export const pluginIssue = (
  app: Application,
  { id, requiresHost = "conversation" }: { id: string; requiresHost?: string }
) => {
  const { conversation, mounts } = pluginHost(app);
  const supported =
    requiresHost === "conversation"
      ? conversation
      : mounts.some((mount) => mount.host === requiresHost && mount.id === id);
  return supported
    ? undefined
    : `Plugin ${id} requires the ${requiresHost} host, unavailable in ${app.label}.`;
};

// Named slots use fixed module paths. Only a conversation host can load
// arbitrary external plugins, whose metadata is checked after resolution.
const localMounts = Object.values(applications).flatMap(
  (app) => pluginHost(app).mounts
);
export const requestedPluginIssue = (app: Application, source: string) => {
  const id = source.replace(/^@chatjs\//u, "");
  return pluginIssue(app, {
    id,
    requiresHost: localMounts.find((mount) => mount.id === id)?.host,
  });
};
