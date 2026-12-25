import { pluginFixture } from "../../../registry/test/plugin";

import { writeProjectFixture } from "../../test/project-fixture";
import { rejects } from "node:assert/strict";
import { afterEach, expect, test } from "bun:test";
import {
  cp,
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { readInstalledPlugins } from "./installed-plugins";
import { recordInstalledSource } from "./source-receipt";
import { planPluginRemoval, removePlugins } from "./remove-plugins";
import { syncPlugins } from "./sync-plugins";
import { directoryFiles } from "./installation-files";

const projectsItem = pluginFixture("projects");
const sharingItem = pluginFixture("sharing");
const mcpItem = pluginFixture("mcp");
const creditsItem = pluginFixture("credits");

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map(async (root) => {
      await rm(root, { recursive: true, force: true });
    })
  );
});
const fixture = async () => {
  const root = await mkdtemp(path.join(tmpdir(), "chatjs-remove-"));
  roots.push(root);
  await writeProjectFixture(root);
  await cp(
    path.resolve(import.meta.dir, "../../../../apps/chat/components.json"),
    path.join(root, "components.json")
  );
  await writeFile(
    path.join(root, "composer-controls.ts"),
    "export const composerControls = myCustomComposition();\n"
  );
  return root;
};
const installedIds = async (root: string) => {
  const plugins = await readInstalledPlugins(root);
  return plugins.map((plugin) => plugin.id);
};
const install = async (root: string, item: typeof projectsItem) => {
  const targets: string[] = [];
  for (const file of item.files) {
    const target = file.target.slice(2);
    targets.push(target);
    // oxlint-disable-next-line no-await-in-loop -- Create a file's parent before copying its source.
    await mkdir(path.dirname(path.join(root, target)), { recursive: true });
    // oxlint-disable-next-line no-await-in-loop -- Finish each fixture file before recording installation ownership.
    await cp(
      path.resolve(import.meta.dir, "../../../registry", file.path),
      path.join(root, target)
    );
  }
  const descriptor = `chatjs/plugins/${item.name}/plugin.json`;
  await writeFile(
    path.join(root, descriptor),
    JSON.stringify(item.meta?.chatjs)
  );
  await recordInstalledSource(root, [...targets, descriptor]);
  await syncPlugins(root);
};

test("removal preserves a shared view used by app code or edited locally", async () => {
  const root = await fixture();
  await install(root, sharingItem);
  const transcript = "chatjs/shared/chat/chat-transcript.tsx";
  const file = path.join(root, transcript);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, "export const ChatTranscript = () => null;");
  await recordInstalledSource(root, [transcript]);
  const preview = async () =>
    await removePlugins(root, ["sharing"], { dryRun: true });
  const unreferenced = await preview();
  expect(unreferenced.files).toContain(transcript);

  const page = path.join(root, "local.tsx");
  await writeFile(
    page,
    'export { ChatTranscript } from "@/chatjs/shared/chat/chat-transcript";'
  );
  const used = await preview();
  expect(used.files).not.toContain(transcript);
  expect(used.retainedShared).toContainEqual({
    file: transcript,
    modified: false,
    consumers: ["local.tsx"],
  });
  await rm(page);
  await writeFile(file, "export const ChatTranscript = () => 'My view';");
  const edited = await preview();
  expect(edited.retainedShared).toContainEqual({
    file: transcript,
    modified: true,
    consumers: [],
  });
  await removePlugins(root, ["sharing"]);
  expect(await readFile(file, "utf-8")).toContain("My view");
});

test("removal checks generated files it will not regenerate and ignores inactive source backups", async () => {
  const root = await fixture();
  await install(root, projectsItem);
  const source =
    'export { projectsChat } from "@/chatjs/plugins/projects/conversation/projects";\n';
  const generated = path.join(root, "chatjs/generated/tools.ts");
  await writeFile(generated, source);
  await rejects(
    removePlugins(root, ["projects"], { dryRun: true }),
    /generated\/tools.ts imports removed source/u
  );
  await rm(generated);
  const backup = path.join(root, "chatjs/removed-plugins/prior/source.ts");
  await mkdir(path.dirname(backup), { recursive: true });
  await writeFile(backup, source);
  const plan = await removePlugins(root, ["projects"], { dryRun: true });
  expect(plan.files).toContain(
    "chatjs/plugins/projects/conversation/projects.ts"
  );
});

test("later installation, removal and sync preserve every app-owned integration", async () => {
  const root = await fixture();
  await mkdir(path.join(root, "integrations"));
  const integrationDirectory = path.resolve(
    import.meta.dir,
    "../../../../apps/chat/integrations"
  );
  const files = await directoryFiles(integrationDirectory, ".");
  const integrationFiles = files.map((file) => file.slice(2));
  const sources = new Map(
    await Promise.all(
      integrationFiles.map(async (file) => {
        const source = `${await readFile(path.join(integrationDirectory, file), "utf-8")}\n// Application customization retained by installation.\n`;
        await mkdir(path.dirname(path.join(root, "integrations", file)), {
          recursive: true,
        });
        await writeFile(path.join(root, "integrations", file), source);
        return [file, source] as const;
      })
    )
  );
  const chatSource = `import { installedChat } from "@/chatjs/generated/installed-chat";
import { composeChat } from "@/chatjs/core/chat/compose";
export const chat = composeChat([...installedChat, { historyFilter: () => undefined }]);
`;
  const billingSource = `import { installedBilling } from "@/chatjs/generated/installed-billing";
import { composeBilling } from "@/chatjs/core/billing/compose";
const selected = composeBilling(installedBilling);
export const billing = { ...selected, canSpend: (ownerId: string) => selected.canSpend(ownerId) };
`;
  await writeFile(path.join(root, "integrations/chat/server.ts"), chatSource);
  await writeFile(path.join(root, "integrations/billing.ts"), billingSource);
  await install(root, projectsItem);
  await install(root, creditsItem);
  await install(root, sharingItem);
  await removePlugins(root, ["projects", "credits"]);
  await syncPlugins(root);
  expect(
    await readFile(path.join(root, "integrations/chat/server.ts"), "utf-8")
  ).toBe(chatSource);
  expect(
    await readFile(path.join(root, "integrations/billing.ts"), "utf-8")
  ).toBe(billingSource);
  await Promise.all(
    [...sources]
      .filter(([file]) => file !== "chat/server.ts" && file !== "billing.ts")
      .map(async ([file, source]) => {
        expect(
          await readFile(path.join(root, "integrations", file), "utf-8")
        ).toBe(source);
      })
  );
  const chat = await readFile(
    path.join(root, "chatjs/generated/installed-chat.ts"),
    "utf-8"
  );
  expect(chat).toContain("@/chatjs/plugins/sharing/conversation/lifecycle");
  expect(chat).not.toContain("@/chatjs/plugins/projects/conversation/projects");
  expect(
    await readFile(
      path.join(root, "chatjs/generated/installed-billing.ts"),
      "utf-8"
    )
  ).toContain("installedBilling: readonly UsageBilling[] = []");
  await install(root, projectsItem);
  await install(root, creditsItem);
  expect(
    await readFile(path.join(root, "integrations/chat/server.ts"), "utf-8")
  ).toBe(chatSource);
  expect(
    await readFile(path.join(root, "integrations/billing.ts"), "utf-8")
  ).toBe(billingSource);
});

test("Projects and Sharing can be removed and reinstalled without editing app composition or dropping schema inputs", async () => {
  const root = await fixture();
  await install(root, projectsItem);
  await install(root, sharingItem);
  const userComposition = await readFile(
    path.join(root, "composer-controls.ts"),
    "utf-8"
  );
  const customized = "// customized sidebar\n";
  const file = "chatjs/plugins/projects/ui/chat-contributions.tsx";
  await writeFile(path.join(root, file), customized);
  const before = await readFile(
    path.join(root, "chatjs/generated/installed-app-ui.ts"),
    "utf-8"
  );
  const plan = await removePlugins(root, ["projects"], { dryRun: true });
  expect(plan.modified).toEqual([file]);
  expect(plan.preserved).toEqual([
    "chatjs/plugins/projects/database/tables.ts",
  ]);
  expect(
    await readFile(
      path.join(root, "chatjs/generated/installed-app-ui.ts"),
      "utf-8"
    )
  ).toBe(before);
  await rejects(removePlugins(root, ["projects"]), /Nothing was removed/u);
  const result = await removePlugins(root, ["projects"], { backup: true });
  expect(result.backup).toBeDefined();
  expect(
    await readFile(path.join(root, `${result.backup}/${file}.bak`), "utf-8")
  ).toBe(customized);
  expect(await installedIds(root)).toEqual(["sharing"]);
  expect(
    await Bun.file(
      path.join(root, "app/(chat)/project/[projectId]/page.tsx")
    ).exists()
  ).toBe(false);
  expect(
    await Bun.file(path.join(root, "agent/hooks/projects.ts")).exists()
  ).toBe(false);
  await syncPlugins(root);
  expect(
    await readFile(
      path.join(root, "chatjs/generated/installed-database.ts"),
      "utf-8"
    )
  ).toContain("chatjs/plugins/projects/database/tables.ts");
  expect(
    await readFile(
      path.join(root, "chatjs/generated/installed-app-ui.ts"),
      "utf-8"
    )
  ).not.toContain("chatjs/plugins/projects");
  await removePlugins(root, ["sharing"]);
  expect(await readInstalledPlugins(root)).toEqual([]);
  expect(
    await Bun.file(path.join(root, "app/(chat)/share/[id]/page.tsx")).exists()
  ).toBe(false);
  expect(await readFile(path.join(root, "composer-controls.ts"), "utf-8")).toBe(
    userComposition
  );
  await install(root, projectsItem);
  await install(root, sharingItem);
  expect(await installedIds(root)).toEqual(["projects", "sharing"]);
});

test("MCP removal retains transitive schema helpers and disconnects composer/settings registrations", async () => {
  const root = await fixture();
  await install(root, mcpItem);
  const schema = path.join(root, "chatjs/plugins/mcp/database/tables.ts");
  const edited = `${await readFile(schema, "utf-8")}\n// Local migration notes\n`;
  await writeFile(schema, edited);
  const result = await removePlugins(root, ["mcp"]);
  expect(await readFile(schema, "utf-8")).toBe(edited);
  expect(result.preserved).toContain(
    "chatjs/plugins/mcp/database/encrypted-text.ts"
  );
  expect(result.preserved).toContain("chatjs/plugins/mcp/validate-env.ts");
  await syncPlugins(root);
  expect(await readInstalledPlugins(root)).toEqual([]);
  for (const name of ["app-ui", "routers"]) {
    expect(
      // oxlint-disable-next-line no-await-in-loop -- Read each independently generated integration point.
      await readFile(
        path.join(root, `chatjs/generated/installed-${name}.ts`),
        "utf-8"
      )
    ).not.toContain("chatjs/plugins/mcp");
  }
});

test("required plugins and app-owned imports block removal before mutation", async () => {
  const root = await fixture();
  await install(root, projectsItem);
  await mkdir(path.join(root, "chatjs/plugins/dependent"));
  await writeFile(
    path.join(root, "chatjs/plugins/dependent/plugin.json"),
    JSON.stringify({
      id: "dependent",
      kind: "plugin",
      contractVersion: 4,
      requiresPlugins: ["projects"],
    })
  );
  await rejects(
    removePlugins(root, ["projects"]),
    /requires installed plugin: projects/u
  );
  await rm(path.join(root, "chatjs/plugins/dependent"), { recursive: true });
  await writeFile(
    path.join(root, "custom.ts"),
    'export { ChatActions } from "@/chatjs/plugins/projects/chat.slots";'
  );
  await rejects(
    removePlugins(root, ["projects"], { backup: true }),
    /custom.ts imports removed source/u
  );
  expect(await installedIds(root)).toEqual(["projects"]);
});

test("symlinked source and unsafe ownership never reach deletion", async () => {
  const root = await fixture();
  await install(root, sharingItem);
  const target = path.join(
    root,
    "chatjs/plugins/sharing/ui/chat-contributions.tsx"
  );
  await rm(target);
  await symlink(path.join(root, "composer-controls.ts"), target);
  await rejects(
    removePlugins(root, ["sharing"], { backup: true }),
    /symlinked/u
  );
  expect(
    await readFile(path.join(root, "composer-controls.ts"), "utf-8")
  ).toContain("myCustomComposition");
});

test("registration write failure restores moved source and previous registrations", async () => {
  const root = await fixture();
  await install(root, sharingItem);
  const target = path.join(root, "chatjs/generated/installed-app-ui.ts");
  const before = await readFile(target, "utf-8");
  await chmod(target, 0o444);
  try {
    await rejects(removePlugins(root, ["sharing"]), /Plugin removal failed/u);
    expect(await readFile(target, "utf-8")).toBe(before);
    expect(await installedIds(root)).toEqual(["sharing"]);
    expect(
      await Bun.file(path.join(root, "app/(chat)/share/[id]/page.tsx")).exists()
    ).toBe(true);
  } finally {
    await chmod(target, 0o644);
  }
});

test("a failed workspace formatter restores the previous schema record, registrations and removed source", async () => {
  const workspace = await fixture();
  const root = path.join(workspace, "app");
  await mkdir(root);
  await writeProjectFixture(root);
  await cp(
    path.join(workspace, "components.json"),
    path.join(root, "components.json")
  );
  await install(root, sharingItem);
  const record = "chatjs/retained-plugin-schemas.json";
  await writeFile(path.join(root, record), '{ "prior": [] }\n');
  const files = [
    record,
    "chatjs/generated/installed-app-ui.ts",
    "chatjs/plugins/sharing/plugin.json",
    "app/(chat)/share/[id]/page.tsx",
  ];
  const contents = async () =>
    await Promise.all(
      files.map(async (file) => await readFile(path.join(root, file), "utf-8"))
    );
  const before = await contents();
  const bin = path.join(workspace, "node_modules/oxfmt/bin");
  await mkdir(bin, { recursive: true });
  await writeFile(
    path.join(bin, "oxfmt"),
    [
      'require("node:fs").writeFileSync(process.argv.at(-1), "partial output");',
      'throw new Error("fixture formatter failed");',
    ].join("\n")
  );
  await rejects(
    removePlugins(root, ["sharing"]),
    /Previous source and registrations restored.*fixture formatter failed/su
  );
  expect(await contents()).toEqual(before);
  expect(await installedIds(root)).toEqual(["sharing"]);
});

test("a confirmed removal cannot delete a newer clean release with the same ID", async () => {
  const root = await fixture();
  await install(root, projectsItem);
  const ids = ["projects"];
  const reviewed = await planPluginRemoval(root, ids);
  const file = "chatjs/plugins/projects/conversation/projects.ts";
  const replacement = `${await readFile(path.join(root, file), "utf-8")}\n// New release\n`;
  await writeFile(path.join(root, file), replacement);
  await recordInstalledSource(root, [file]);
  await rejects(
    removePlugins(root, ids, { reviewed }),
    /changed since the removal preview/u
  );
  expect(await readFile(path.join(root, file), "utf-8")).toBe(replacement);
  const current = await planPluginRemoval(root, ids);
  await removePlugins(root, ids, { reviewed: current });
  expect(await installedIds(root)).toEqual([]);
});
