import type { WebApplicationId } from "../../../registry/applications";
import type { AgentRecipe } from "./agent-recipe";
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import type { PackageManager } from "#cli/types";
import { logger } from "#cli/utils/logger";
import { scaffoldFromTemplate } from "./scaffold";
import { readUiBase } from "#cli/utils/ui-compatibility";
import { initializeShadcn, runNativeShadcn } from "./initialize-shadcn";
import { parseJsonObject, requireJsonObject } from "./json-object";
import { prepareScaffoldUi } from "./scaffold-ui";
import { cleanNativeLayoutImports } from "./native-layout";
import { configureAppIcons } from "../../../ui/next/scripts/configure-app-icons.mts";

// Only plugins use these in Chat. Their registry dependencies let shadcn
// add the selected native implementation on create or a later install.
export const pluginPrimitives: ReadonlySet<string> = new Set([
  "alert-dialog",
  "checkbox",
  "command",
  "empty",
  "field",
  "label",
  "popover",
  "select",
  "switch",
  "table",
]);

const shellFiles = [
  "package.json",
  "tsconfig.json",
  "next.config.ts",
  "postcss.config.mjs",
  "app/layout.tsx",
];
// Connected Board consumes the remote channel. Chat keeps one source tree
// for both deployments so its web and worker bindings stay in sync.
const localWorkerFiles = new Set([
  "agent",
  "chatjs/shared/board/thread-channel.ts",
  "chatjs/shared/board/direct-reply.ts",
  "lib/eve/lifecycle",
  "lib/eve/project-agent.ts",
  "lib/eve/session-policy.ts",
  "scripts/worker-cli.mts",
  "scripts/run-board.mts",
  "chatjs/core/hosting/worker.mts",
  "scripts/build-eve.ts",
  "scripts/check-workflow-backend.ts",
  "scripts/eve-setup.ts",
  "scripts/eve-setup-config.ts",
  "scripts/setup-workflows.ts",
]);
const nativeOwned = new Set([
  "components.json",
  "package.json",
  "app/globals.css",
  "app/layout.tsx",
  "lib/utils.ts",
  "hooks/use-mobile.ts",
]);

export const scaffoldNativeProject = async (
  cwd: string,
  packageManager: PackageManager,
  args: readonly string[],
  recipe?: AgentRecipe,
  app: WebApplicationId = "chat",
  channelOnly = false
): Promise<void> => {
  // Keep the core payload outside the framework root so native file discovery
  // never sees a preconfigured Base application or its primitives.
  const core = await mkdtemp(path.join(path.dirname(cwd), ".chatjs-core-"));
  try {
    await scaffoldFromTemplate(core, { packageManager, app });
    const config = parseJsonObject(
      await readFile(path.join(core, "components.json"), "utf-8"),
      "Template components.json"
    );
    await mkdir(path.join(cwd, "app"), { recursive: true });
    const frameworkFiles = [
      ...shellFiles,
      ...(packageManager === "pnpm" ? ["pnpm-workspace.yaml"] : []),
    ];
    await Promise.all(
      frameworkFiles.map(async (file) => {
        await cp(path.join(core, file), path.join(cwd, file), {
          recursive: true,
        });
      })
    );
    await writeFile(
      path.join(cwd, "app/globals.css"),
      '@import "tailwindcss";\n@import "./chatjs.css";\n'
    );
    // The additive application layer contains no native theme/font tokens.
    await cp(
      path.join(core, "app/chatjs.css"),
      path.join(cwd, "app/chatjs.css")
    );
    if (recipe) {
      await Promise.all(
        recipe.native.map(async (file) => {
          const target = path.join(cwd, file.path);
          await mkdir(path.dirname(target), { recursive: true });
          await writeFile(target, file.content);
        })
      );
    } else {
      logger.info("Setting up appearance and UI components…");
      await initializeShadcn(cwd, args);
      const base = await readUiBase(cwd);
      const primitiveFiles = await readdir(path.join(core, "components/ui"), {
        withFileTypes: true,
      });
      const primitives = primitiveFiles
        .filter((file) => file.isFile() && file.name.endsWith(".tsx"))
        .map((file) => file.name.slice(0, -4))
        .filter((name) => app !== "chat" || !pluginPrimitives.has(name))
        .filter((name) => base !== "ui-sdk" || name !== "direction");
      await runNativeShadcn(cwd, [
        "add",
        "--yes",
        "--overwrite",
        ...primitives,
      ]);
    }
    // Native owns its generated config, CSS, fonts, utilities and primitives.
    // Compositions are copied only after that stage has completed successfully.
    await cp(core, cwd, {
      recursive: true,
      filter: (file) => {
        const relative = path.relative(core, file).split(path.sep).join("/");
        return (
          !(channelOnly && localWorkerFiles.has(relative)) &&
          !nativeOwned.has(relative) &&
          !/^components\/ui\/[^/]+\.tsx$/u.test(relative)
        );
      },
    });
    const layoutPath = path.join(cwd, "app/layout.tsx");
    await writeFile(
      layoutPath,
      cleanNativeLayoutImports(await readFile(layoutPath, "utf-8"))
    );
    const configPath = path.join(cwd, "components.json");
    const native = parseJsonObject(
      await readFile(configPath, "utf-8"),
      "Native components.json"
    );
    native.registries = {
      ...requireJsonObject(native.registries ?? {}, "Native registries"),
      ...requireJsonObject(config.registries, "ChatJS registries"),
    };
    await writeFile(configPath, `${JSON.stringify(native, null, 2)}\n`);
    await prepareScaffoldUi(cwd, app);
    await configureAppIcons(cwd);
  } finally {
    await rm(core, { recursive: true, force: true });
  }
};
