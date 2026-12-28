/// <reference lib="es2023" />
import type { PluginDefinition } from "./metadata";

type Composition =
  | { composition: "contribute"; exclusive?: never }
  | { composition: "provide" | "override"; exclusive: string };

type Convention = Composition & {
  registration: string;
  /** Only specify a path when the application has a customization module. */
  integration?: string;
  previous?: string;
  app?: string;
};

// Paths are relative to chatjs/plugins/<id>/. Only exact relative paths participate in discovery.
const entry = <File extends string>(file: File, convention: Convention) => ({
  file,
  exports: ["default"],
  ...convention,
});

// These default exports join named React slots in the same per-plugin binding.
export const uiEntries = [
  { file: "markdown.ts", key: "streamdown" },
  { file: "tool-results.ts", key: "toolResults" },
] as const;

export type UiEntry = (typeof uiEntries)[number]["file"];
export const isUiEntry = (file: string): file is UiEntry =>
  uiEntries.some((item) => item.file === file);

export const pluginEntries = [
  entry("tool-ui.ts", {
    composition: "contribute",
    registration: "installed-tool-ui",
    integration: "tools/ui",
  }),
  ...uiEntries.map(({ file }) =>
    entry(file, {
      composition: "contribute",
      registration: "installed-app-ui",
    })
  ),
  entry("conversation/projects.ts", {
    app: "chat",
    composition: "provide",
    registration: "installed-projects",
    integration: "chat/server",
    exclusive: "project selection",
  }),
  entry("conversation/lifecycle.ts", {
    app: "chat",
    composition: "contribute",
    previous: "chat-server.ts",
    registration: "installed-chat",
    integration: "chat/server",
  }),
  entry("router.ts", {
    app: "chat",
    composition: "contribute",
    registration: "installed-routers",
  }),
  entry("configuration-schema.ts", {
    composition: "contribute",
    registration: "installed-plugin-config",
    integration: "tools/configuration",
  }),
  entry("instrumentation.ts", {
    app: "chat",
    composition: "contribute",
    registration: "installed-instrumentation",
  }),
  entry("cleanup.ts", {
    app: "chat",
    composition: "contribute",
    registration: "installed-cleanup",
  }),
  entry("auth/session-profile.ts", {
    app: "chat",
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
  }),
  entry("auth/form.tsx", {
    composition: "provide",
    previous: "auth-form.tsx",
    registration: "installed-auth-ui",
    integration: "auth/form",
    exclusive: "authentication UI",
  }),
  entry("auth/sign-out.ts", {
    composition: "override",
    previous: "sign-out.ts",
    registration: "installed-sign-out",
    integration: "auth/sign-out",
    exclusive: "authentication UI",
  }),
  entry("auth/signed-out.tsx", {
    app: "chat",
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
  }),
  entry("billing.ts", {
    app: "chat",
    composition: "provide",
    registration: "installed-billing",
    integration: "billing",
    exclusive: "usage billing",
  }),
  entry("conversation/model-visibility.ts", {
    app: "chat",
    composition: "provide",
    previous: "model-visibility.ts",
    registration: "installed-model-visibility",
    integration: "chat/model-visibility",
    exclusive: "model visibility",
  }),
  entry("conversation/turn-models.ts", {
    app: "chat",
    composition: "provide",
    previous: "turn-models.ts",
    registration: "installed-turn-models",
    exclusive: "the turn model picker",
  }),
  entry("conversation/submit.ts", {
    app: "chat",
    composition: "override",
    previous: "submit-turn.ts",
    registration: "installed-submit-turn",
    exclusive: "turn submission",
  }),
  entry("conversation/create.ts", {
    app: "chat",
    composition: "override",
    previous: "creation-handler.ts",
    registration: "installed-creation",
    exclusive: "the creation handler",
  }),
  entry("board/agent-runtime.ts", {
    app: "board",
    composition: "provide",
    registration: "installed-board-agent-runtime",
    integration: "board/native-agent-runtime",
    exclusive: "Board agent runtime",
  }),
  entry("conversation/uploads.ts", {
    app: "chat",
    composition: "provide",
    previous: "uploads.ts",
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
  | "requiresApp"
  | "streamdown"
  | "requiresCapabilities"
>;

export const pluginEntriesForApp = (app: string) =>
  pluginEntries.filter((item) => item.app === undefined || item.app === app);

const retiredUi = ["app-ui.ts", "chat-ui.ts", "layout-ui.ts"];
export const reservedPluginFiles = [
  ...retiredUi,
  ...pluginEntries.map(({ file }) => file),
  ...pluginEntries.flatMap(({ previous }) =>
    previous === undefined ? [] : [previous]
  ),
];

// One module per application surface. Its value exports name the React slots.
export const isSlotName = (name: string) => /^[A-Z]\w*$/u.test(name);
export const slotSurface = (file: string) =>
  /^(?<surface>[a-z][a-z0-9-]*)\.slots\.tsx$/u.exec(file)?.groups?.surface;

export const slotModules = (plugin: Pick<EntrySource, "id" | "files">) => {
  const root = `chatjs/plugins/${plugin.id}/`;
  return plugin.files
    .flatMap((path) => {
      if (!path.startsWith(root)) {
        return [];
      }
      const file = path.slice(root.length);
      const surface = slotSurface(file);
      return surface === undefined ? [] : [{ file, surface }];
    })
    .toSorted((a, b) => a.file.localeCompare(b.file, "en"));
};

export const pluginRoutes = (plugin: EntrySource) => {
  const root = `chatjs/plugins/${plugin.id}/`;
  const files = new Set(plugin.files);
  for (const file of retiredUi) {
    if (files.has(root + file)) {
      throw new Error(
        `${plugin.id}: replace ${file} with named components in <surface>.slots.tsx, Markdown providers in markdown.ts or dynamic results in tool-results.ts.`
      );
    }
  }
  const markdown = files.has(`${root}markdown.ts`);
  if (
    markdown !== (plugin.streamdown !== undefined) ||
    (markdown && plugin.requiresCapabilities?.includes("markdown") !== true)
  ) {
    throw new Error(
      `${plugin.id}: Streamdown providers need markdown.ts, declared streamdown keys and the markdown capability.`
    );
  }
  for (const { previous, file } of pluginEntries) {
    if (previous !== undefined && files.has(root + previous)) {
      throw new Error(
        `${plugin.id}: rename ${previous} to ${file} for this release.`
      );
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

  const fixed = pluginEntries.filter(({ file, app }) => {
    const present =
      file === "auth/session-profile.ts"
        ? plugin.sessionAuthenticator !== undefined
        : files.has(root + file);
    if (present && app !== undefined && plugin.requiresApp !== app) {
      throw new Error(
        `${plugin.id}: ${file} is reserved for plugins with requiresApp: "${app}". Move ordinary helpers into a subdirectory.`
      );
    }
    return present;
  });
  return [
    ...fixed,
    ...slotModules(plugin).map(({ file, surface }) => ({
      ...entry(file, {
        composition: "contribute",
        registration: slotRegistration(surface),
      }),
      exports: [],
    })),
  ];
};

export const slotRegistration = (surface: string) =>
  surface === "layout" ? "installed-layout" : "installed-app-ui";

export const hasPluginUi = (
  plugin: EntrySource,
  scope: "installed-app-ui" | "installed-layout"
) => pluginRoutes(plugin).some(({ registration }) => registration === scope);

export const hasPluginEntry = (plugin: EntrySource, file: PluginEntry) =>
  pluginRoutes(plugin).some((route) => route.file === file);

// Setup reads the descriptor directly. Validate the export without importing
// the plugin or adding it to the application's runtime registrations.
export const pluginEntryExports = (plugin: EntrySource) => {
  const routes = pluginRoutes(plugin).filter(
    ({ exports: names }) => names.length > 0
  );
  const validator = "validate-env.ts";
  return plugin.files.includes(`chatjs/plugins/${plugin.id}/${validator}`)
    ? [...routes, { file: validator, exports: ["default"] }]
    : routes;
};
