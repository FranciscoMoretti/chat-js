import { z } from "zod";
import { verifyFileViewers } from "./file-viewers";
import { verifyCustomizedChat } from "./customized-chat";
import { verifyInstallationParity } from "./installation-parity";
import { generateInstallation } from "../../registry/scripts/installation-generator";
import { encodeAppPreset } from "../../registry/app-preset";
import { installationSelectionSchema } from "../../registry/installation";
import { pluginRegistrationTargets } from "../src/utils/sync-plugins";
import { pluginDefinitionSchema } from "../../registry/metadata";
import { parsePackageJson } from "../src/helpers/package-manifest";
import { expect, it } from "bun:test";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { rejects } from "node:assert/strict";
import {
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { run } from "./run-command";

const selections = [
  "none",
  "desktop",
  "projects",
  "feedback",
  "followup-suggestions",
  "search",
  "model-preferences",
  "model-picker",
  "parallel-responses",
  "ai-titles",
  "sharing",
  "credits",
  "guest-chat",
] as const;
const baseSelection = installationSelectionSchema.parse({
  gateway: "openai",
  sandbox: "default",
  storage: { source: "memory" },
});
const pickerPresets = new Set(["none", "model-picker", "parallel-responses"]);
const pluginTables = [
  "UserCredit",
  "GuestRuntimeSession",
  "GuestRuntimeRate",
  "Project",
  "EveChatProject",
  "EveVote",
  "EveFollowup",
  "EveResponseGroup",
  "EveSearchText",
  "UserModelPreference",
];
const expectedTables: Record<(typeof selections)[number], readonly string[]> = {
  none: [],
  desktop: [],
  projects: ["Project", "EveChatProject"],
  feedback: ["EveVote"],
  "followup-suggestions": ["EveFollowup"],
  search: ["EveSearchText"],
  "model-preferences": ["UserModelPreference"],
  "model-picker": [],
  "parallel-responses": ["EveResponseGroup"],
  "ai-titles": [],
  sharing: [],
  credits: ["UserCredit"],
  "guest-chat": ["GuestRuntimeSession", "GuestRuntimeRate"],
};

const verifyFeatureFiles = async (cwd: string, selection: string) => {
  const pluginDirectory = path.join(cwd, "chatjs/plugins");
  const installedPlugins = existsSync(pluginDirectory)
    ? await readdir(pluginDirectory)
    : [];
  expect(installedPlugins.toSorted()).toEqual(
    selection === "none" ? [] : [selection]
  );
  const expectedFiles = [
    ["chatjs/shared/chat/chat-transcript.tsx", ["guest-chat", "sharing"]],
    ["chatjs/shared/chat/scoped-sessions.ts", ["guest-chat"]],
    ["chatjs/plugins/guest-chat/README.md", ["guest-chat"]],
    ["chatjs/plugins/projects/routes/conversation-workspace.tsx", ["projects"]],
    ["chatjs/shared/media/media-generation.ts", []],
    ["components/ui/command.tsx", ["search"]],
    ["components/ui/alert-dialog.tsx", ["projects"]],
    ["components/ui/table.tsx", ["model-preferences"]],
    ["components/ui/switch.tsx", ["model-preferences", "parallel-responses"]],
    [
      "chatjs/ui/popover-button.tsx",
      ["sharing", "projects", "model-picker", "parallel-responses"],
    ],
    ["chatjs/plugins/sharing/ui/dialog-button.tsx", ["sharing"]],
    ["chatjs/shared/artifacts/images.ts", []],
    ["components/ui/drawer.tsx", []],
    ["components/test-dom-harness.ts", []],
  ] as const;
  for (const [file, owners] of expectedFiles) {
    expect(existsSync(path.join(cwd, file))).toBe(
      owners.some((id) => id === selection)
    );
  }
  for (const route of [
    "chatjs/plugins/parallel-responses/parallel-response-picker.tsx",
    "chatjs/plugins/parallel-responses/conversation/submit.ts",
    "chatjs/plugins/parallel-responses/response-group-input.ts",
    "chatjs/plugins/parallel-responses/router.ts",
  ]) {
    expect(existsSync(path.join(cwd, route))).toBe(
      selection === "parallel-responses"
    );
  }
  expect(existsSync(path.join(cwd, "lib/eve/response-group-input.ts"))).toBe(
    false
  );
  expect(existsSync(path.join(cwd, "components/model-selector-view.tsx"))).toBe(
    false
  );
  expect(
    existsSync(path.join(cwd, "components/eve/eve-model-picker.tsx"))
  ).toBe(false);
  const visiblePicker =
    selection === "model-picker" || selection === "parallel-responses";
  for (const file of [
    "chatjs/shared/chat/model-selector.tsx",
    "chatjs/ui/model-selector/model-selector-view.tsx",
    "chatjs/ui/model-selector/use-optimistic-model-selection.ts",
  ]) {
    expect(existsSync(path.join(cwd, file))).toBe(visiblePicker);
  }
  expect(
    existsSync(
      path.join(cwd, "chatjs/plugins/model-picker/single-model-picker.tsx")
    )
  ).toBe(selection === "model-picker");
  expect(existsSync(path.join(cwd, "chatjs/ui/model-logo.tsx"))).toBe(
    visiblePicker || selection === "model-preferences"
  );
  const pickerEntry = await readFile(
    path.join(cwd, "chatjs/generated/installed-turn-models.ts"),
    "utf-8"
  );
  expect(pickerEntry).toContain(
    visiblePicker
      ? `@/chatjs/plugins/${selection}/conversation/turn-models`
      : "@/lib/conversations/turn-models"
  );
  expect(
    await readFile(
      path.join(cwd, "components/eve/eve-conversation.tsx"),
      "utf-8"
    )
  ).toContain("@/chatjs/generated/installed-turn-models");
};

const createPluginArgs = (
  selection: (typeof selections)[number],
  installed: typeof baseSelection
): string[] =>
  selection === "model-picker"
    ? ["--gateway", "openai", "--storage-provider", "memory"]
    : [
        "--app-preset",
        encodeAppPreset(
          pickerPresets.has(selection) ? installed : baseSelection
        ),
      ];

const discovery = z.object({
  diagnosticsSummary: z.object({ errors: z.literal(0) }),
  sources: z.array(z.object({ logicalPath: z.string() })),
});

const verifyWorkerInstallation = async (
  cwd: string,
  cliEntry: string,
  selection: (typeof selections)[number]
) => {
  const manifest = discovery.parse(
    await Bun.file(
      path.join(cwd, ".output/.eve/discovery/agent-discovery-manifest.json")
    ).json()
  );
  const paths = new Set(manifest.sources.map((source) => source.logicalPath));
  expect(paths.has("hooks/conversation.ts")).toBe(true);
  for (const plugin of ["projects", "followup-suggestions", "search"]) {
    expect(paths.has(`hooks/${plugin}.ts`)).toBe(selection === plugin);
  }
  if (selection === "ai-titles" || selection === "followup-suggestions") {
    const feature = selection === "ai-titles" ? "title" : "suggestion";
    const file = `chatjs/plugins/${selection}/${feature}-model.ts`;
    const policy = path.join(cwd, "lib/model-policy.ts");
    const original = await readFile(policy, "utf-8");
    const checkModel = async (installed: boolean) => {
      expect(existsSync(path.join(cwd, file))).toBe(installed);
      expect(await readFile(policy, "utf-8")).toBe(original);
      await run(cwd, [
        "bun",
        "-e",
        `import assert from "node:assert/strict";
import { modelPolicy } from "./lib/model-policy";
import { gatewayModelDefaults } from "./chatjs/providers/gateway-defaults";
assert.equal("tools" in modelPolicy, false);
${
  installed
    ? `const { ${feature}Model } = await import("./${file}");
assert.equal(${feature}Model, gatewayModelDefaults.roles.light);`
    : ""
}`,
      ]);
    };
    await checkModel(true);
    await run(cwd, ["node", cliEntry, "remove", selection, "--yes"]);
    await checkModel(false);
    await run(cwd, ["node", cliEntry, "add", selection, "--yes"]);
    await checkModel(true);
  }
  if (selection === "none") {
    await run(cwd, [
      "bun",
      "-e",
      `import assert from "node:assert/strict";
import { agentOptions } from "./agent/options";
import { modelPolicy } from "./lib/model-policy";
import { isWebChatModelAllowed } from "./lib/ai/web-chat-models";
assert.deepEqual(modelPolicy.modelIds, ["gpt-5-nano"]);
assert.equal("modelIds" in (await Bun.file("package.json").json()).chatjs, false);
assert.deepEqual((await Bun.file("chatjs/agent-recipe.json").json()).selection.app.modelIds, modelPolicy.modelIds);
assert.equal(isWebChatModelAllowed("gpt-5-nano"), true);
assert.equal(isWebChatModelAllowed("gpt-5-mini"), false);
assert.equal("modelIds" in agentOptions, false);`,
    ]);
    // Non-Bun projects have no replay recipe. Hosting must survive its absence.
    await rm(path.join(cwd, "chatjs/agent-recipe.json"));
    const config = execFileSync("node", [cliEntry, "config"], {
      cwd,
      encoding: "utf-8",
    });
    expect(JSON.parse(config)).toMatchObject({
      installation: {
        infrastructure: { target: "self-hosted", workflows: "postgres" },
      },
    });
    await verifyFileViewers(cwd, cliEntry, "components/attachment-card.tsx");
  }
};

/** Reuse the packed CLI/registry fixture, keeping each app outside the workspace. */
export const testChatPluginSelections = (
  root: string,
  cliEntry: string
): void => {
  it("customized Chat retains application mounts through plugin installation and removal", async () => {
    const name = "customized-chat";
    await run(root, [
      "node",
      cliEntry,
      "create",
      name,
      "--yes",
      ...createPluginArgs("none", baseSelection),
    ]);
    await verifyCustomizedChat(path.join(root, name), cliEntry);
  }, 300_000);
  it.each([...selections])(
    "chat plugins: %s installs and compiles independently",
    async (selection) => {
      const name = `chat-plugin-${selection}`;
      const cwd = path.join(root, name);
      const installed = {
        ...baseSelection,
        ...(selection === "none" && {
          app: { kind: "chat" as const, modelIds: ["gpt-5-nano"] },
          hosting: { target: "self-hosted" as const },
        }),
        plugins: selection === "none" ? [] : [selection],
      };
      await run(root, [
        "node",
        cliEntry,
        "create",
        name,
        "--yes",
        ...createPluginArgs(selection, installed),
      ]);

      if (!pickerPresets.has(selection)) {
        await run(cwd, ["node", cliEntry, "add", selection, "--yes"]);
      }
      if (selection === "model-picker") {
        // Creating the default preset skips the host import check used by add.
        await run(cwd, ["node", cliEntry, "remove", selection, "--yes"]);
        await run(cwd, ["node", cliEntry, "add", selection, "--yes"]);
        await run(cwd, ["node", cliEntry, "sync", "--check"]);
      }
      // Checking the actual tree prevents a copied reference preset from masking
      // accidental imports of an omitted plugin during compilation.
      expect(existsSync(path.join(cwd, "app/(chat)/share/[id]/page.tsx"))).toBe(
        selection === "sharing"
      );
      expect(existsSync(path.join(cwd, "app/api/eve-guest/route.ts"))).toBe(
        selection === "guest-chat"
      );
      expect(
        existsSync(path.join(cwd, "app/(auth)/device-login/page.tsx"))
      ).toBe(selection === "desktop");
      expect(existsSync(path.join(cwd, "electron/package.json"))).toBe(false);
      await verifyFeatureFiles(cwd, selection);
      expect(
        [
          "app/api/agent-response-groups/route.ts",
          "app/api/agent-response-groups/[id]/route.ts",
        ].some((route) => existsSync(path.join(cwd, route)))
      ).toBe(false);
      const registrations = await Promise.all(
        [
          "installed-turn-models",
          "installed-submit-turn",
          "installed-creation",
          "installed-routers",
        ].map(
          async (entry) =>
            await readFile(
              path.join(cwd, `chatjs/generated/${entry}.ts`),
              "utf-8"
            )
        )
      );
      expect(
        registrations.map((source) =>
          source.includes("/plugins/parallel-responses/")
        )
      ).toEqual([
        selection === "parallel-responses",
        selection === "parallel-responses",
        selection === "parallel-responses",
        selection === "parallel-responses",
      ]);
      const installedPackage = parsePackageJson(
        await readFile(path.join(cwd, "package.json"), "utf-8")
      );
      const dependencies = installedPackage.dependencies ?? {};
      expect("@better-auth/electron" in dependencies).toBe(
        selection === "desktop"
      );
      expect("cmdk" in dependencies).toBe(
        ["search", "model-picker", "parallel-responses"].includes(selection)
      );
      const predicted = await generateInstallation(installed);
      // Compare the shared renderer with independently packaged registry installation.
      // Targets come from manifests and the real registration generator, not a test inventory.
      const targets = new Set([
        ...pluginRegistrationTargets("chat"),
        ...predicted.items
          .filter(
            (item) =>
              pluginDefinitionSchema.safeParse(item.meta?.chatjs).success
          )
          .flatMap((item) =>
            (item.files ?? []).map((file) => file.target?.slice(2) ?? "")
          ),
      ]);
      for (const file of targets) {
        const expected = predicted.files.get(file);
        if (expected === undefined) {
          throw new Error(`Missing predicted output: ${file}`);
        }
        // oxlint-disable-next-line no-await-in-loop -- Report byte parity at the exact declared installation target.
        expect(await readFile(path.join(cwd, file), "utf-8")).toBe(expected);
      }
      await verifyInstallationParity(cwd, installed, name);
      await run(cwd, ["bun", "run", "test:types"]);
      if (["none", "projects"].includes(selection)) {
        await run(cwd, ["bun", "run", "lint"]);
      }
      if (selection === "desktop") {
        const companion = path.join(cwd, "electron");
        const web = path.join(cwd, "chatjs/plugins/desktop/plugin.json");
        const cli = async (...args: string[]) => {
          await run(cwd, ["node", cliEntry, ...args]);
        };
        await cli("remove", "desktop", "--yes");
        expect(existsSync(web)).toBe(false);
        await mkdir(companion);
        await writeFile(path.join(companion, "package.json"), "{}");
        await rejects(cli("add", "--electron", "--yes"), /existing electron/u);
        expect(existsSync(web)).toBe(false);
        await rename(companion, path.join(root, "unrelated-folder"));
        await cli("add", "--electron", "--dry-run");
        expect(existsSync(companion)).toBe(false);
        await run(cwd, ["node", cliEntry, "add", "--electron", "--yes"]);
        await cli("sync", "--check");
        await run(companion, ["bun", "install"]);
        await run(companion, ["bun", "run", "build"]);
        expect(existsSync(path.join(companion, "dist/main.js"))).toBe(true);
        const configuration = await readFile(
          path.join(companion, "src/config.ts"),
          "utf-8"
        );
        expect(configuration).toContain("../branding.json");
        expect(configuration).not.toContain("@/");
        expect(configuration).not.toContain("../lib/config");
        await writeFile(
          path.join(companion, "custom.txt"),
          "preserve companion changes"
        );
        await rejects(
          cli("remove", "desktop", "--yes"),
          /companion requires the Desktop/u
        );
        expect(existsSync(web)).toBe(true);
        const saved = path.join(root, "saved-electron");
        await rename(companion, saved);
        await cli("remove", "desktop", "--yes");
        expect(existsSync(web)).toBe(false);
        await rename(saved, companion);
        await rejects(cli("sync"), /companion requires the Desktop/u);
        await cli("add", "--electron", "--yes");
        await cli("sync");
        await cli("add", "--electron", "--yes");
        expect(
          await readFile(path.join(companion, "custom.txt"), "utf-8")
        ).toBe("preserve companion changes");
        const createdName = "chat-created-desktop";
        await run(root, [
          "node",
          cliEntry,
          "create",
          createdName,
          "--yes",
          "--app-preset",
          encodeAppPreset({ ...baseSelection, targets: ["electron"] }),
        ]);
        const created = path.join(root, createdName);
        const { parseAgentRecipe } =
          await import("../src/helpers/agent-recipe");
        const recipe = parseAgentRecipe(
          await Bun.file(path.join(created, "chatjs/agent-recipe.json")).json()
        );
        expect(recipe.selection.targets).toEqual(["electron"]);
        expect(recipe.selection.plugins).not.toContain("desktop");
        expect(existsSync(path.join(created, "electron/package.json"))).toBe(
          true
        );
        expect(
          existsSync(path.join(created, "chatjs/plugins/desktop/plugin.json"))
        ).toBe(true);
        expect(
          await readFile(
            path.join(created, "chatjs/generated/installed-auth.ts"),
            "utf-8"
          )
        ).toContain("@/chatjs/plugins/desktop/auth/provider");
      }

      await writeFile(
        path.join(cwd, "plugin-schema.config.ts"),
        `
import config from "./drizzle.generate.config";
export default { ...config, out: "./plugin-schema" };
`
      );
      await run(cwd, [
        "bunx",
        "--no-install",
        "drizzle-kit",
        "generate",
        "--config=plugin-schema.config.ts",
      ]);
      const schemaFiles = await readdir(path.join(cwd, "plugin-schema"));
      const migrations = schemaFiles.filter((file) => file.endsWith(".sql"));
      expect(migrations).toHaveLength(1);
      const sql = await readFile(
        path.join(cwd, "plugin-schema", migrations[0]),
        "utf-8"
      );
      expect(sql).toContain('CREATE TABLE "EveChat"');
      expect(sql).toContain('CREATE TABLE "EveConversation"');
      for (const table of pluginTables) {
        expect(sql.includes(`CREATE TABLE "${table}"`)).toBe(
          expectedTables[selection].includes(table)
        );
      }

      await writeFile(
        path.join(cwd, "plugin-environment.mjs"),
        `
process.env.AUTH_SECRET = "isolated-plugin-fixture-auth-secret";
process.env.DATABASE_URL = "postgres://fixture:fixture@127.0.0.1:1/fixture";
process.env.WORKFLOW_POSTGRES_URL = process.env.DATABASE_URL;
process.env.EVE_GATEWAY_SECRET = "isolated-plugin-fixture-gateway-secret";
process.env.EVE_INTERNAL_ORIGIN = "http://127.0.0.1:1";
process.env.OPENAI_API_KEY = "fixture-key";
`
      );
      let lifecycleMethod = "onDeleteConversations";
      if (selection === "parallel-responses") {
        lifecycleMethod = "onFenceConversations";
      }
      if (selection === "projects") {
        lifecycleMethod = "onCreate";
      }
      if (selection === "ai-titles") {
        lifecycleMethod = "afterCreate";
      }
      if (selection === "sharing") {
        lifecycleMethod = "publicReadFilter";
      }
      await writeFile(
        path.join(cwd, "plugin-lifecycle-probe.ts"),
        `
import assert from "node:assert/strict";
import { installedChat } from "./chatjs/generated/installed-chat";
import { chat } from "./integrations/chat/server";
import { installedSessionProfiles } from "./chatjs/generated/installed-session-profiles";
import { installedCleanupTasks } from "./chatjs/generated/installed-cleanup";
import { findSessionProfile } from "./agent/lib/chat/session-profile";
import { requireAccountSession } from "./lib/eve/session-identity";
assert.equal(installedSessionProfiles.length, ${selection === "guest-chat" ? 1 : 0});
assert.equal(installedCleanupTasks.length, ${selection === "guest-chat" ? 1 : 0});
assert.equal(await findSessionProfile({ auth: { initiator: { authenticator: "slack-webhook" } } }), null);
await assert.rejects(findSessionProfile({ auth: { initiator: { authenticator: "chatjs-missing" } } }), /not installed/u);
assert.throws(() => requireAccountSession({ auth: { initiator: { authenticator: "chatjs-disposable-guest" } } }));
for (const profile of installedSessionProfiles) {
  assert.equal(await findSessionProfile({ auth: { initiator: { authenticator: profile.authenticator } } }), profile);
  assert.ok(profile.authenticate);
  assert.equal(await profile.authenticate(new Request("http://localhost/eve/v1/session")), null);
}
import { billing } from "./integrations/billing";
assert.equal(billing.debit !== undefined, ${selection === "credits"});
${selection === "none" ? 'assert.equal(await billing.canSpend("fixture-owner"), true);' : ""}
assert.equal(installedChat.length, ${["none", "desktop", "credits", "model-preferences", "model-picker", "guest-chat"].includes(selection) ? 0 : 1});
assert.deepEqual(await chat.links("fixture-owner", []), new Map());
for (const plugin of installedChat) {
  if (${selection !== "projects"}) assert.equal(plugin.pluginId, ${JSON.stringify(selection)});
  assert.equal(typeof plugin.${lifecycleMethod}, "function");
}
`
      );
      // Plain Node catches server-only/Next imports that tsc accepts. No database
      // or network is needed: the lifecycle probe only asks for empty chat links.
      await run(cwd, [
        "node",
        "--import",
        "./plugin-environment.mjs",
        "--import",
        "tsx",
        "plugin-lifecycle-probe.ts",
      ]);
      // Use the native compiler directly: the app's eve:build wrapper also runs
      // deployment database checks, which are unrelated to import isolation.
      await run(cwd, [
        "node",
        "--import",
        "./plugin-environment.mjs",
        "node_modules/eve/bin/eve.js",
        "build",
      ]);
      expect(
        await Bun.file(path.join(cwd, ".output/server/index.mjs")).exists()
      ).toBe(true);
      await verifyWorkerInstallation(cwd, cliEntry, selection);
    },
    300_000
  );
};
