import type { PluginDefinition } from "./metadata";

interface Convention {
  registration: string;
  exports?: readonly string[];
  /** Only specify a path when the application has a customization module. */
  integration?: string;
  exclusive?: string;
  web?: boolean;
}

// Paths are relative to chatjs/plugins/<id>/. Helpers can use the same names in subdirectories.
const entry = <File extends string>(file: File, convention: Convention) => ({
  file,
  exports: ["default"],
  ...convention,
});

const pluginEntries = [
  entry("app-ui.ts", {
    exports: ["appUi"],
    registration: "installed-app-ui",
    web: true,
  }),
  entry("chat-server.ts", {
    registration: "installed-chat",
    integration: "chat/server",
  }),
  entry("router.ts", {
    exports: ["router"],
    registration: "installed-routers",
  }),
  entry("layout-ui.ts", {
    exports: ["layoutUi"],
    registration: "installed-layout",
    web: true,
  }),
  entry("configuration-schema.ts", {
    exports: ["configSchema"],
    registration: "installed-plugin-config",
    integration: "tools/configuration",
    web: true,
  }),
  entry("instrumentation.ts", {
    registration: "installed-instrumentation",
  }),
  entry("cleanup.ts", {
    registration: "installed-cleanup",
  }),
  entry("session-profile.ts", {
    registration: "installed-session-profiles",
  }),
  entry("auth-server.ts", {
    registration: "installed-auth",
    integration: "auth/server",
    exclusive: "authentication",
    web: true,
  }),
  entry("auth-form.tsx", {
    registration: "installed-auth-ui",
    integration: "auth/form",
    exclusive: "authentication UI",
    web: true,
  }),
  entry("sign-out.ts", {
    registration: "installed-sign-out",
    integration: "auth/sign-out",
    exclusive: "authentication UI",
    web: true,
  }),
  entry("signed-out.tsx", {
    registration: "installed-signed-out",
    integration: "auth/signed-out",
    exclusive: "the signed-out screen",
  }),
  entry("navigation.ts", {
    registration: "installed-navigation",
    integration: "navigation",
    exclusive: "modified navigation",
    web: true,
  }),
  entry("billing.ts", {
    registration: "installed-billing",
    integration: "billing",
    exclusive: "usage billing",
  }),
  entry("model-visibility.ts", {
    exports: ["useModelVisibility"],
    registration: "installed-model-visibility",
    integration: "chat/model-visibility",
    exclusive: "model visibility",
  }),
  entry("turn-models.ts", {
    exports: [
      "TurnModelPicker",
      "PendingResponseCards",
      "editSelection",
      "operationModelSelection",
      "selectedModelIds",
    ],
    registration: "installed-turn-models",
    exclusive: "the turn model picker",
  }),
  entry("submit-turn.ts", {
    exports: ["submitTurn"],
    registration: "installed-submit-turn",
    exclusive: "turn submission",
  }),
  entry("creation-handler.ts", {
    exports: ["creationHandler"],
    registration: "installed-creation",
    exclusive: "the creation handler",
  }),
  entry("uploads.ts", {
    exports: ["attachmentUploads"],
    registration: "installed-uploads",
    integration: "chat/uploads",
    exclusive: "attachment uploads",
  }),
] as const;

export type PluginEntry = (typeof pluginEntries)[number]["file"];

type EntrySource = Pick<
  PluginDefinition,
  | "id"
  | "files"
  | "sessionAuthenticator"
  | "requiresHost"
  | "requiresCapabilities"
>;

export const pluginEntriesForHost = (conversation: boolean) =>
  pluginEntries.filter(({ web }) => conversation || web === true);

// A capability-only plugin uses the common web entries. Existing unqualified
// plugins rely on the conversation interface, including its server entries.
export const requiredPluginHost = (
  plugin: Pick<PluginDefinition, "requiresHost" | "requiresCapabilities">
) =>
  plugin.requiresHost ??
  ((plugin.requiresCapabilities?.length ?? 0) > 0 ? undefined : "conversation");

const legacyEntry = "chat-ui.ts";

export const reservedPluginFiles = [
  ...pluginEntries.map(({ file }) => file),
  legacyEntry,
];

export const pluginRoutes = (plugin: EntrySource) => {
  const root = `chatjs/plugins/${plugin.id}/`;
  const files = new Set(plugin.files);
  if (files.has(root + legacyEntry)) {
    throw new Error(
      `${plugin.id}: rename chat-ui.ts (chatUi) to app-ui.ts (appUi) for this release.`
    );
  }
  if (
    files.has(`${root}session-profile.ts`) &&
    plugin.sessionAuthenticator === undefined
  ) {
    throw new Error(
      `${plugin.id}: session-profile.ts requires sessionAuthenticator. Declare the authenticator or move this helper into a subdirectory.`
    );
  }
  const conversation = requiredPluginHost(plugin) === "conversation";
  return pluginEntries.filter(({ file, web }) => {
    const present =
      file === "session-profile.ts"
        ? plugin.sessionAuthenticator !== undefined
        : files.has(root + file);
    if (present && web !== true && !conversation) {
      throw new Error(
        `${plugin.id}: ${file} is reserved for plugins with requiresHost: "conversation". Move ordinary helpers into a subdirectory.`
      );
    }
    return present;
  });
};

export const hasPluginEntry = (plugin: EntrySource, file: PluginEntry) =>
  pluginRoutes(plugin).some((route) => route.file === file);

export const entryExports = (file: PluginEntry): readonly string[] => {
  const convention = pluginEntries.find((candidate) => candidate.file === file);
  if (!convention) {
    throw new Error(`Unknown plugin entry ${file}`);
  }
  return convention.exports;
};
