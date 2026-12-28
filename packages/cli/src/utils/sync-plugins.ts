import { checkElectronIntegration } from "./electron-target";
import { installedWebApp } from "./installed-app";
import {
  supportsDesktop,
  applications,
  pluginIssue,
  webApplicationIds,
} from "../../../registry/applications";
import type { WebApplicationId } from "../../../registry/applications";
import { validatePluginContributions } from "../../../registry/plugin-contributions";
import type { PluginEntry, UiEntry } from "../../../registry/plugin-entry";
import {
  hasPluginUi,
  isUiEntry,
  pluginEntriesForApp,
  slotModules,
} from "../../../registry/plugin-entry";
import { assertUiCompatibility } from "./ui-compatibility";
import { writeGeneratedFiles } from "./write-generated-files";
import { assertCurrentInstallationLayout } from "./installation-layout";
import { preflight } from "./preflight";
import { uiBindings } from "../../../registry/scripts/ui-slots";
import type { SlotModule } from "../../../registry/scripts/ui-slots";
import { rm } from "node:fs/promises";
import path from "node:path";
import type { PluginDefinition } from "../../../registry/metadata";
import { installedSlots, readInstalledPlugins } from "./installed-plugins";
import { planDatabaseSchemas } from "./sync-database";
import { generatedRegistrationSource } from "./generated-registration-source";
import { pluginBindings } from "./plugin-bindings";
import { pluginItems } from "../../../registry/src/plugins/catalog";

const imports = (entries: readonly { readonly source: string }[]): string =>
  entries
    .map(({ source }) => source)
    .filter(Boolean)
    .join("\n");

const pluginTitle = (id: string): string =>
  id
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join("");

const modulePath = (file: PluginEntry) =>
  file.slice(0, -path.extname(file).length);

// Every single-export convention uses the same binding allocation and import path.
const fileEntries = (
  plugins: readonly PluginDefinition[],
  file: PluginEntry,
  suffix: string,
  reserved?: string
) => {
  const bindings = pluginBindings(
    plugins.map((plugin) => {
      const { id } = plugin;
      const title = pluginTitle(id);
      return {
        id,
        plugin,
        preferred: title.charAt(0).toLowerCase() + title.slice(1) + suffix,
      };
    }),
    reserved === undefined ? [] : [reserved]
  );
  return bindings.map(({ id, name, plugin }) => ({
    name,
    plugin,
    source: `import ${name} from "@/chatjs/plugins/${id}/${modulePath(file)}";`,
  }));
};

// Keep typed arrays even for exclusive providers so absence is type-checked too.
const typedList = (
  entries: readonly { readonly source: string; readonly name: string }[],
  name: string,
  type: string,
  source: string,
  property = ""
) =>
  `${imports(entries)}
import type { ${type} } from "${source}";
export const ${name}: readonly ${type}${property}[] = [${entries.map((entry) => entry.name).join(", ")}];`;

const renderRouters = (plugins: readonly PluginDefinition[]): string => {
  const routers = fileEntries(plugins, "router.ts", "Router");
  return `${imports(routers)}
export const installedRouters = [${routers.map(({ name }) => name).join(", ")}] as const;`;
};

const renderInstrumentation = (
  plugins: readonly PluginDefinition[]
): string => `import type { InstrumentationRegistration } from "@/chatjs/core/installation/contracts";

export const installedInstrumentation: readonly InstrumentationRegistration[] = [${plugins
  .map(
    ({ id }) => `async () => {
  const { default: register${pluginTitle(id)} } = await import("@/chatjs/plugins/${id}/instrumentation");
  await register${pluginTitle(id)}();
}`
  )
  .join(",\n")}];`;

const composeLifecycle = (
  file:
    | "conversation/submit.ts"
    | "conversation/create.ts"
    | "conversation/turn-models.ts",
  name: string,
  plugin: PluginDefinition | undefined,
  factory: string,
  host: string
) => {
  const extension = plugin
    ? `import contribution from "@/chatjs/plugins/${plugin.id}/${modulePath(file)}";`
    : "";
  return `import { ${factory} } from "@/lib/conversations/${host}";
${extension}
export const ${name} = ${factory}(${plugin ? "contribution" : ""});`;
};

const renderPluginRegistrations = (
  plugins: readonly PluginDefinition[],
  databaseSchemas: string,
  app: WebApplicationId,
  contributors: ReturnType<typeof validatePluginContributions>,
  modules: ReadonlyMap<string, readonly SlotModule[]> = new Map()
): Map<string, string> => {
  const entries = (file: PluginEntry, suffix: string, reserved?: string) =>
    fileEntries(contributors(file), file, suffix, reserved);
  const config = entries("configuration-schema.ts", "");
  const uploads = entries("conversation/uploads.ts", "", "installedUploads");
  const modelVisibility = entries(
    "conversation/model-visibility.ts",
    "",
    "installedModelVisibility"
  );
  const projects = entries(
    "conversation/projects.ts",
    "Selection",
    "installedProjects"
  );
  const chat = entries(
    "conversation/lifecycle.ts",
    "Chat",
    "installedChat"
  ).map(({ name, source, plugin }) => ({
    source,
    name: `{ ...${name}, pluginId: ${JSON.stringify(plugin.id)} }`,
  }));
  const renderUi = (
    scope: "installed-app-ui" | "installed-layout",
    name: string
  ) => {
    const bindings = uiBindings(scope);
    const clients = pluginBindings(
      plugins
        .filter((plugin) => hasPluginUi(plugin, scope))
        .map((plugin) => {
          const title = pluginTitle(plugin.id);
          return {
            id: plugin.id,
            plugin,
            preferred: `${title.charAt(0).toLowerCase() + title.slice(1)}Client`,
          };
        }),
      []
    );
    const rows = clients.map(({ plugin, name: local }) =>
      bindings.bind(
        plugin,
        local,
        modules.get(plugin.id) ?? [],
        (file) => `@/chatjs/plugins/${plugin.id}/${file.slice(0, -3)}`
      )
    );
    return `"use client";
${bindings.imports().join("\n")}
import type { UiPlugin } from "@/chatjs/core/ui/slots";
export const ${name}: readonly UiPlugin[] = [${rows.join(", ")}];`;
  };
  const signedOut = entries(
    "auth/signed-out.tsx",
    "Screen",
    "installedSignedOutScreens"
  );
  const profiles = entries(
    "auth/session-profile.ts",
    "Profile",
    "installedSessionProfiles"
  );
  const cleanup = entries("cleanup.ts", "Cleanup", "installedCleanupTasks");
  const authentication = entries("auth/provider.ts", "Auth", "installedAuth");
  const forms = entries(
    "auth/form.tsx",
    "Form",
    "installedAuthenticationForms"
  );
  const signOut = entries(
    "auth/sign-out.ts",
    "SignOut",
    "installedSignOutHandlers"
  );
  const navigation = entries(
    "navigation.ts",
    "Navigation",
    "installedNavigationHandlers"
  );
  const billing = entries("billing.ts", "Billing", "installedBilling");
  const picker = contributors("conversation/turn-models.ts").at(0);
  const creation = contributors("conversation/create.ts").at(0);
  const submitter = contributors("conversation/submit.ts").at(0);
  const toolUi = entries("tool-ui.ts", "ToolUi");
  const names = toolUi.map(({ plugin }) => plugin.nativeTool?.name);
  const boardRuntime = entries("board/agent-runtime.ts", "BoardRuntime");
  const contents: Record<Exclude<PluginEntry, UiEntry>, string> = {
    "tool-ui.ts": `${imports(toolUi)}
import type { ValidatedToolRenderer } from "@/chatjs/core/tools/define-renderer";
import type { LucideIcon } from "lucide-react";
export const nativeRenderers: Readonly<Record<string, ValidatedToolRenderer>> = {${toolUi.map(({ name }, index) => `${JSON.stringify(`tool-${names[index]}`)}: ${name}.renderer`).join(", ")}};
export const nativeComposerTools: Readonly<Record<string, { icon: LucideIcon; name: string; shortName: string }>> = {${toolUi.map(({ name }, index) => `${JSON.stringify(names[index])}: ${name}.composer`).join(", ")}};`,

    "conversation/turn-models.ts": `"use client";\n${composeLifecycle(
      "conversation/turn-models.ts",
      "{ TurnModelPicker, selectedModelIds, PendingResponseCards, editSelection, operationModelSelection }",
      picker,
      "resolveTurnModels",
      "turn-models"
    )}`,
    "conversation/submit.ts": composeLifecycle(
      "conversation/submit.ts",
      "submitTurn",
      submitter,
      "createTurnSubmitter",
      "single-turn"
    ),
    "conversation/create.ts": composeLifecycle(
      "conversation/create.ts",
      "creationHandler",
      creation,
      "createCreationHandler",
      "single-creation"
    ),
    "auth/signed-out.tsx": typedList(
      signedOut,
      "installedSignedOutScreens",
      "SignedOutScreenComponent",
      "@/chatjs/core/chat/turn-model-picker"
    ),
    "auth/session-profile.ts": `${imports(profiles)}
import type { SessionProfile } from "@/chatjs/core/session/contracts";
${profiles.map(({ plugin, name }) => `if (${name}.authenticator !== ${JSON.stringify(plugin.sessionAuthenticator)}) throw new Error("Session profile identity disagrees with its descriptor.");`).join("\n")}
export const installedSessionProfiles: readonly SessionProfile[] = [${profiles.map(({ name }) => name).join(", ")}];`,
    "cleanup.ts": `${imports(cleanup)}
import type { CleanupTask } from "@/lib/cleanup/contracts";
export const installedCleanupTasks: readonly CleanupTask[] = [${cleanup.map(({ plugin, name }) => `{ id: ${JSON.stringify(plugin.id)}, run: ${name} }`).join(", ")}];`,
    "auth/provider.ts": typedList(
      authentication,
      "installedAuth",
      "AuthenticationIntegration",
      "@/chatjs/core/authentication/contracts"
    ),
    "auth/form.tsx": typedList(
      forms,
      "installedAuthenticationForms",
      "AuthenticationUi",
      "@/chatjs/core/authentication/contracts",
      '["Form"]'
    ),
    "auth/sign-out.ts": typedList(
      signOut,
      "installedSignOutHandlers",
      "AuthenticationUi",
      "@/chatjs/core/authentication/contracts",
      '["signOut"]'
    ),
    "navigation.ts": `${imports(navigation)}
export const installedNavigationHandlers: readonly (() => boolean)[] = [${navigation.map(({ name }) => name).join(", ")}];`,
    "billing.ts": typedList(
      billing,
      "installedBilling",
      "UsageBilling",
      "@/chatjs/core/billing/contracts"
    ),
    "conversation/model-visibility.ts": typedList(
      modelVisibility,
      "installedModelVisibility",
      "ModelVisibility",
      "@/chatjs/core/installation/contracts"
    ),
    "conversation/projects.ts": typedList(
      projects,
      "installedProjects",
      "ProjectSelection",
      "@/chatjs/core/chat/contracts"
    ),
    "conversation/lifecycle.ts": `${projects.length ? 'import { installedProjects } from "@/chatjs/generated/installed-projects";' : ""}
${imports(chat)}
import type { ChatServerIntegration } from "@/chatjs/core/chat/contracts";
type Registration = ChatServerIntegration & { readonly pluginId?: string };
export const installedChat: readonly Registration[] = [${projects.length ? "...installedProjects," : ""}${chat.map(({ name }) => name).join(", ")}];`,
    "configuration-schema.ts": `${imports(config)}
export const installedPluginConfig = { ${config.map(({ name }) => name).join(", ")} };`,
    "router.ts": renderRouters(contributors("router.ts")),
    "instrumentation.ts": renderInstrumentation(
      contributors("instrumentation.ts")
    ),
    "board/agent-runtime.ts": `${boardRuntime.map(({ plugin, name }) => `import ${name} from "../plugins/${plugin.id}/board/agent-runtime.ts";`).join("\n")}
import type { BoardAgentRuntime } from "@/integrations/board/native-agent-runtime";
export const installedBoardAgentRuntime: BoardAgentRuntime | null = ${boardRuntime[0]?.name ?? "null"};`,
    "conversation/uploads.ts": typedList(
      uploads,
      "installedUploads",
      "AttachmentUploadIntegration",
      "@/chatjs/core/installation/contracts"
    ),
  };

  const registrations: (readonly [string, string])[] = [
    ["installed-app-ui", renderUi("installed-app-ui", "installedAppPlugins")],
    [
      "installed-layout",
      renderUi("installed-layout", "installedLayoutPlugins"),
    ],
    [
      "installed",
      `${app === "chat" ? `export const nativeToolControls: readonly string[] = ${JSON.stringify(names)};\nexport const hasProjectSelection = ${projects.length > 0};\n` : ""}export const installedPlugins: ReadonlySet<string> = new Set(${plugins.length > 0 ? JSON.stringify(plugins.map((plugin) => plugin.id)) : ""});`,
    ],
  ];
  for (const { file, registration } of pluginEntriesForApp(app)) {
    if (!isUiEntry(file)) {
      registrations.push([registration, contents[file]]);
    }
  }
  return new Map([
    ["chatjs/generated/installed-database.ts", databaseSchemas],
    ...registrations.map(
      ([name, content]) =>
        [
          `chatjs/generated/${name}.ts`,
          generatedRegistrationSource(
            `// Generated by chat-js sync. Do not edit. Customize integrations/ or plugin source; inspect ownership with chat-js status.\n${content}\n`
          ),
        ] as const
    ),
  ]);
};
const pluginRegistrationTargets = (app: WebApplicationId) => [
  ...renderPluginRegistrations(
    [],
    "",
    app,
    validatePluginContributions([])
  ).keys(),
];

// Source reference checks and installation snapshots cover every generated path.
const allPluginRegistrationTargets = [
  ...new Set(webApplicationIds.flatMap(pluginRegistrationTargets)),
];

const planPluginRegistrations = async (
  cwd: string,
  input: readonly PluginDefinition[],
  options: {
    readonly retainedSchemas?: Readonly<Record<string, readonly string[]>>;
    readonly app?: WebApplicationId;
    readonly proposedFiles?: ReadonlyMap<string, string>;
  } = {}
): Promise<Map<string, string>> => {
  const webApp = options.app ?? (await installedWebApp(cwd));
  if (webApp === undefined) {
    return new Map();
  }
  await assertCurrentInstallationLayout(cwd);
  // The target preview, add, upgrade and sync must agree even when requests arrive out of order.
  const plugins = input.toSorted((left, right) =>
    left.id.localeCompare(right.id, "en")
  );
  for (const plugin of plugins) {
    const issue = pluginIssue(applications[webApp], plugin);
    if (issue !== undefined) {
      throw new Error(issue);
    }
  }
  if (supportsDesktop(applications[webApp])) {
    await checkElectronIntegration(cwd, plugins);
  }
  await assertUiCompatibility(cwd, plugins);
  const contributors = validatePluginContributions(plugins);
  const databaseSchemas = await planDatabaseSchemas(
    cwd,
    plugins,
    options.retainedSchemas,
    options.proposedFiles
  );
  const ui = plugins.filter((plugin) => slotModules(plugin).length > 0);
  await preflight(
    cwd,
    ui.flatMap((plugin) =>
      slotModules(plugin).map(
        ({ file }) => `chatjs/plugins/${plugin.id}/${file}`
      )
    )
  );
  return renderPluginRegistrations(
    plugins,
    databaseSchemas,
    webApp,
    contributors,
    new Map(
      ui.map((plugin) => [
        plugin.id,
        installedSlots(cwd, plugin, options.proposedFiles),
      ])
    )
  );
};

const syncPlugins = async (
  cwd: string,
  options: Readonly<{
    expected?: readonly string[];
    app?: WebApplicationId;
  }> = {}
): Promise<void> => {
  await assertCurrentInstallationLayout(cwd);
  const plugins = await readInstalledPlugins(cwd);
  for (const id of options.expected ?? []) {
    if (!plugins.some((plugin) => plugin.id === id)) {
      throw new Error(
        `Missing plugin descriptor: chatjs/plugins/${id}/plugin.json`
      );
    }
  }
  await writeGeneratedFiles(
    cwd,
    await planPluginRegistrations(cwd, plugins, { app: options.app })
  );
};

// Creation removes reference plugins; app-owned composition never needs source edits.
const initializePluginUi = async (
  cwd: string,
  app: WebApplicationId = "chat"
): Promise<void> => {
  // The reference preset's plugin sources, including adapters, are explicit.
  await Promise.all(
    pluginItems.flatMap((item) =>
      item.files.map(async (file) => {
        await rm(path.join(cwd, file.target.slice(2)), { force: true });
      })
    )
  );
  await rm(path.join(cwd, "chatjs/plugins"), { force: true, recursive: true });
  await syncPlugins(cwd, { app });
};

export {
  allPluginRegistrationTargets,
  initializePluginUi,
  planPluginRegistrations,
  pluginRegistrationTargets,
  syncPlugins,
};
