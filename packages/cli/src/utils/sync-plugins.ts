import { installedWebApp } from "./installed-app";
import {
  applications,
  pluginHost,
  pluginIssue,
  webApplicationIds,
} from "../../../registry/applications";
import type { WebApplicationId } from "../../../registry/applications";
import { validatePluginContributions } from "./plugin-contributions";
import type { PluginEntry } from "../../../registry/plugin-entry";
import {
  entryExports,
  pluginEntriesForHost,
} from "../../../registry/plugin-entry";
import { assertUiCompatibility } from "./ui-compatibility";
import { writeGeneratedFiles } from "./write-generated-files";
import { assertCurrentInstallationLayout } from "./installation-layout";
import { rm } from "node:fs/promises";
import path from "node:path";
import type { PluginDefinition } from "../../../registry/metadata";
import { readInstalledPlugins } from "./installed-plugins";
import { planDatabaseSchemas } from "./sync-database";
import { generatedRegistrationSource } from "./generated-registration-source";
import { pluginBindings } from "./plugin-bindings";
import { pluginItems } from "../../../registry/src/plugins/catalog";

const imports = (entries: readonly { readonly source: string }[]): string =>
  entries.map(({ source }) => source).join("\n");

const pluginTitle = (id: string): string =>
  id
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join("");

const defaultEntries = (
  plugins: readonly PluginDefinition[],
  file: PluginEntry,
  suffix: string,
  reserved: string
) => {
  const moduleName = path.basename(file, path.extname(file));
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
    [reserved]
  );
  return bindings.map(({ id, name, plugin }) => ({
    plugin,
    name,
    source: `import ${name} from "@/chatjs/plugins/${id}/${moduleName}";`,
  }));
};

const fileEntries = (
  plugins: readonly PluginDefinition[],
  file: PluginEntry,
  suffix?: string
) => {
  const [exported] = entryExports(file);
  const bindings = pluginBindings(
    plugins.map(({ id }) => {
      const title = pluginTitle(id);
      return {
        id,
        preferred:
          suffix === undefined
            ? exported
            : title.charAt(0).toLowerCase() + title.slice(1) + suffix,
      };
    }),
    []
  );
  return bindings.map(({ id, name }) => ({
    name,
    source: `import { ${exported === name ? name : `${exported} as ${name}`} } from "@/chatjs/plugins/${id}/${path.parse(file).name}";`,
  }));
};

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
  file: "submit-turn.ts" | "creation-handler.ts",
  plugin: PluginDefinition | undefined,
  factory: string,
  host: string
) => {
  const [name] = entryExports(file);
  const extension = plugin
    ? `import { ${name} as contribution } from "@/chatjs/plugins/${plugin.id}/${path.parse(file).name}";`
    : "";
  return `import { ${factory} } from "@/lib/eve/${host}";
${extension}
export const ${name} = ${factory}(${plugin ? "contribution" : ""});`;
};

const renderPluginRegistrations = (
  plugins: readonly PluginDefinition[],
  databaseSchemas: string,
  app: WebApplicationId,
  contributors: ReturnType<typeof validatePluginContributions>
): Map<string, string> => {
  const entries = (file: PluginEntry, suffix: string, reserved: string) =>
    defaultEntries(contributors(file), file, suffix, reserved);
  const named = (file: PluginEntry, suffix?: string) =>
    fileEntries(contributors(file), file, suffix);
  const config = named("configuration-schema.ts", "");
  const layout = named("layout-ui.ts", "Layout");
  const uploads = named("uploads.ts");
  const modelVisibility = named("model-visibility.ts");
  const chat = entries("chat-server.ts", "Chat", "installedChat");
  const appUi = named("app-ui.ts", "Client");
  const signedOut = entries(
    "signed-out.tsx",
    "Screen",
    "installedSignedOutScreens"
  );
  const profiles = entries(
    "session-profile.ts",
    "Profile",
    "installedSessionProfiles"
  );
  const cleanup = entries("cleanup.ts", "Cleanup", "installedCleanupTasks");
  const authentication = entries("auth-server.ts", "Auth", "installedAuth");
  const forms = entries(
    "auth-form.tsx",
    "Form",
    "installedAuthenticationForms"
  );
  const signOut = entries("sign-out.ts", "SignOut", "installedSignOutHandlers");
  const navigation = entries(
    "navigation.ts",
    "Navigation",
    "installedNavigationHandlers"
  );
  const billing = entries("billing.ts", "Billing", "installedBilling");
  const picker = contributors("turn-models.ts").at(0);
  const creation = contributors("creation-handler.ts").at(0);
  const pickerSource = picker
    ? `@/chatjs/plugins/${picker.id}/turn-models`
    : "@/lib/eve/default-turn-models";
  const submitter = contributors("submit-turn.ts").at(0);
  const contents: Record<PluginEntry, string> = {
    "turn-models.ts": `export { ${entryExports("turn-models.ts").join(", ")} } from "${pickerSource}";`,
    "submit-turn.ts": composeLifecycle(
      "submit-turn.ts",
      submitter,
      "createTurnSubmitter",
      "single-turn"
    ),
    "creation-handler.ts": composeLifecycle(
      "creation-handler.ts",
      creation,
      "createCreationHandler",
      "single-creation"
    ),
    "signed-out.tsx": `${imports(signedOut)}
import type { ComponentType } from "react";
export const installedSignedOutScreens: readonly ComponentType[] = [${signedOut.map(({ name }) => name).join(", ")}];`,
    "session-profile.ts": `${imports(profiles)}
import type { SessionProfile } from "@/chatjs/core/session/contracts";
${profiles.map(({ plugin, name }) => `if (${name}.authenticator !== ${JSON.stringify(plugin.sessionAuthenticator)}) throw new Error("Session profile identity disagrees with its descriptor.");`).join("\n")}
export const installedSessionProfiles: readonly SessionProfile[] = [${profiles.map(({ name }) => name).join(", ")}];`,
    "cleanup.ts": `${imports(cleanup)}
import type { CleanupTask } from "@/lib/cleanup/contracts";
export const installedCleanupTasks: readonly CleanupTask[] = [${cleanup.map(({ plugin, name }) => `{ id: ${JSON.stringify(plugin.id)}, run: ${name} }`).join(", ")}];`,
    "auth-server.ts": `${imports(authentication)}
import type { AuthenticationIntegration } from "@/chatjs/core/authentication/contracts";
export const installedAuth: readonly AuthenticationIntegration[] = [${authentication.map(({ name }) => name).join(", ")}];`,
    "auth-form.tsx": `${imports(forms)}
import type { AuthenticationUi } from "@/chatjs/core/authentication/contracts";
export const installedAuthenticationForms: readonly AuthenticationUi["Form"][] = [${forms.map(({ name }) => name).join(", ")}];`,
    "sign-out.ts": `${imports(signOut)}
import type { AuthenticationUi } from "@/chatjs/core/authentication/contracts";
export const installedSignOutHandlers: readonly AuthenticationUi["signOut"][] = [${signOut.map(({ name }) => name).join(", ")}];`,
    "navigation.ts": `${imports(navigation)}
export const installedNavigationHandlers: readonly (() => boolean)[] = [${navigation.map(({ name }) => name).join(", ")}];`,
    "billing.ts": `${imports(billing)}
import type { UsageBilling } from "@/chatjs/core/billing/contracts";
export const installedBilling: readonly UsageBilling[] = [${billing.map(({ name }) => name).join(", ")}];`,
    "model-visibility.ts": `${imports(modelVisibility)}\nimport type { ModelVisibility } from "@/chatjs/core/installation/contracts";\nexport const installedModelVisibility: readonly ModelVisibility[] = [${modelVisibility.map(({ name }) => name).join(", ")}];`,
    "chat-server.ts": `${imports(chat)}\nimport type { ChatServerIntegration } from "@/chatjs/core/chat/contracts";\nexport const installedChat: readonly ChatServerIntegration[] = [${chat.map(({ name }) => name).join(", ")}];`,
    "app-ui.ts": `"use client";\n${imports(appUi)}\nimport type { UiPlugin } from "@/chatjs/core/ui/slots";\nexport const installedAppPlugins: readonly UiPlugin[] = [${appUi.map(({ name }) => name).join(", ")}];`,
    "configuration-schema.ts": `${imports(config)}
export const installedPluginConfig = { ${config.map(({ name }) => name).join(", ")} };`,
    "router.ts": renderRouters(contributors("router.ts")),
    "instrumentation.ts": renderInstrumentation(
      contributors("instrumentation.ts")
    ),
    "layout-ui.ts": `"use client";\n${imports(layout)}\nimport type { UiPlugin } from "@/chatjs/core/ui/slots";\nexport const installedLayoutPlugins: readonly UiPlugin[] = [${layout.map(({ name }) => name).join(", ")}];`,
    "uploads.ts": `${imports(uploads)}\nimport type { AttachmentUploadIntegration } from "@/chatjs/core/installation/contracts";\nexport const installedUploads: readonly AttachmentUploadIntegration[] = [${uploads.map(({ name }) => name).join(", ")}];`,
  };
  const host = pluginHost(applications[app]);
  const registrations: (readonly [string, string])[] = [
    [
      "installed",
      `export const installedPlugins: ReadonlySet<string> = new Set(${plugins.length > 0 ? JSON.stringify(plugins.map((plugin) => plugin.id)) : ""});`,
    ],
  ];
  for (const { file, registration } of pluginEntriesForHost(
    host.conversation
  )) {
    registrations.push([registration, contents[file]]);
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
  plugins: readonly PluginDefinition[],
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
  for (const plugin of plugins) {
    const issue = pluginIssue(applications[webApp], plugin);
    if (issue !== undefined) {
      throw new Error(issue);
    }
  }
  await assertUiCompatibility(cwd, plugins);
  const contributors = validatePluginContributions(plugins);
  const databaseSchemas = await planDatabaseSchemas(
    cwd,
    plugins,
    options.retainedSchemas,
    options.proposedFiles
  );
  return renderPluginRegistrations(
    plugins,
    databaseSchemas,
    webApp,
    contributors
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
