import type { PluginDefinition } from "./metadata";

type Composition =
  | { composition: "contribute"; exclusive?: never }
  | { composition: "provide" | "override"; exclusive: string };

type Convention = Composition & {
  registration: string;
  exports?: readonly string[];
  /** Only specify a path when the application has a customization module. */
  integration?: string;
  previous?: string;
  web?: boolean;
};

// Paths are relative to chatjs/plugins/<id>/. Only exact relative paths participate in discovery.
const entry = <File extends string>(file: File, convention: Convention) => ({
  file,
  exports: ["default"],
  ...convention,
});

const pluginEntries = [
  entry("app-ui.ts", {
    composition: "contribute",
    previous: "chat-ui.ts",
    exports: ["appUi"],
    registration: "installed-app-ui",
    web: true,
  }),
  entry("conversation/projects.ts", {
    composition: "provide",
    registration: "installed-projects",
    integration: "chat/server",
    exclusive: "project selection",
  }),
  entry("conversation/lifecycle.ts", {
    composition: "contribute",
    previous: "chat-server.ts",
    registration: "installed-chat",
    integration: "chat/server",
  }),
  entry("router.ts", {
    composition: "contribute",
    exports: ["router"],
    registration: "installed-routers",
  }),
  entry("layout-ui.ts", {
    composition: "contribute",
    exports: ["layoutUi"],
    registration: "installed-layout",
    web: true,
  }),
  entry("configuration-schema.ts", {
    composition: "contribute",
    exports: ["configSchema"],
    registration: "installed-plugin-config",
    integration: "tools/configuration",
    web: true,
  }),
  entry("instrumentation.ts", {
    composition: "contribute",
    registration: "installed-instrumentation",
  }),
  entry("cleanup.ts", {
    composition: "contribute",
    registration: "installed-cleanup",
  }),
  entry("auth/session-profile.ts", {
    composition: "contribute",
    previous: "session-profile.ts",
    registration: "installed-session-profiles",
  }),
  entry("auth/provider.ts", {
    composition: "provide",
    previous: "auth-server.ts",
    registration: "installed-auth",
    integration: "auth/server",
    exclusive: "authentication",
    web: true,
  }),
  entry("auth/form.tsx", {
    composition: "provide",
    previous: "auth-form.tsx",
    registration: "installed-auth-ui",
    integration: "auth/form",
    exclusive: "authentication UI",
    web: true,
  }),
  entry("auth/sign-out.ts", {
    composition: "override",
    previous: "sign-out.ts",
    registration: "installed-sign-out",
    integration: "auth/sign-out",
    exclusive: "authentication UI",
    web: true,
  }),
  entry("auth/signed-out.tsx", {
    composition: "provide",
    previous: "signed-out.tsx",
    registration: "installed-signed-out",
    integration: "auth/signed-out",
    exclusive: "the signed-out screen",
  }),
  entry("navigation.ts", {
    composition: "override",
    registration: "installed-navigation",
    integration: "navigation",
    exclusive: "modified navigation",
    web: true,
  }),
  entry("billing.ts", {
    composition: "provide",
    registration: "installed-billing",
    integration: "billing",
    exclusive: "usage billing",
  }),
  entry("conversation/model-visibility.ts", {
    composition: "provide",
    previous: "model-visibility.ts",
    exports: ["useModelVisibility"],
    registration: "installed-model-visibility",
    integration: "chat/model-visibility",
    exclusive: "model visibility",
  }),
  entry("conversation/turn-models.ts", {
    composition: "provide",
    previous: "turn-models.ts",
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
  entry("conversation/submit.ts", {
    composition: "override",
    previous: "submit-turn.ts",
    exports: ["submitTurn"],
    registration: "installed-submit-turn",
    exclusive: "turn submission",
  }),
  entry("conversation/create.ts", {
    composition: "override",
    previous: "creation-handler.ts",
    exports: ["creationHandler"],
    registration: "installed-creation",
    exclusive: "the creation handler",
  }),
  entry("conversation/uploads.ts", {
    composition: "provide",
    previous: "uploads.ts",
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

export const reservedPluginFiles = [
  ...pluginEntries.map(({ file }) => file),
  ...pluginEntries.flatMap(({ previous }) =>
    previous === undefined ? [] : [previous]
  ),
];

export const pluginRoutes = (plugin: EntrySource) => {
  const root = `chatjs/plugins/${plugin.id}/`;
  const files = new Set(plugin.files);
  for (const { previous, file } of pluginEntries) {
    if (previous !== undefined && files.has(root + previous)) {
      const rename =
        previous === "chat-ui.ts"
          ? "chat-ui.ts (chatUi) to app-ui.ts (appUi)"
          : `${previous} to ${file}`;
      throw new Error(`${plugin.id}: rename ${rename} for this release.`);
    }
  }
  if (
    files.has(`${root}auth/session-profile.ts`) &&
    plugin.sessionAuthenticator === undefined
  ) {
    throw new Error(
      `${plugin.id}: auth/session-profile.ts requires sessionAuthenticator. Declare the authenticator or move this helper into a subdirectory.`
    );
  }
  const conversation = requiredPluginHost(plugin) === "conversation";
  return pluginEntries.filter(({ file, web }) => {
    const present =
      file === "auth/session-profile.ts"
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
