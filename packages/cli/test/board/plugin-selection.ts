import { expect, it } from "bun:test";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { applications, pluginItemFor } from "../../../registry/applications";
import type { PluginDefinition } from "../../../registry/metadata";
import { pluginRoutes } from "../../../registry/plugin-entry";
import { pluginItems } from "../../../registry/src/plugins/catalog";
import { readInstalledPlugins } from "../../src/utils/installed-plugins";
import { run } from "../run-command";

const verifySelection = async (
  cwd: string,
  plugin: PluginDefinition,
  active: boolean
) => {
  const generated = async (name: string) =>
    await readFile(path.join(cwd, "chatjs/generated", `${name}.ts`), "utf-8");
  const installed = await readInstalledPlugins(cwd);
  expect(installed.map(({ id }) => id)).toEqual(active ? [plugin.id] : []);
  await Promise.all(
    pluginRoutes(plugin).map(async ({ file, registration }) => {
      const text = await generated(registration);
      const target = `chatjs/plugins/${plugin.id}/${file}`;
      expect(existsSync(path.join(cwd, target))).toBe(active);
      const entry = `@/${target.slice(0, -path.extname(file).length)}`;
      expect(text.split(JSON.stringify(entry))).toHaveLength(active ? 2 : 1);
    })
  );
  // Removing a plugin leaves its database schema in place to preserve data.
  const database = await generated("installed-database");
  for (const schema of plugin.databaseSchemas ?? []) {
    expect(database.split(schema)).toHaveLength(2);
  }
  await run(cwd, ["bun", "run", "test:types"]);
};

// CHATJS_BOARD_MATRIX=1 bun run --cwd packages/cli test:gateways --test-name-pattern '^board plugins:'
export const testBoardPluginSelections = (root: string, cli: string) => {
  const ids = new Set(pluginItems.map(({ meta }) => meta.chatjs.id));
  for (const id of ids) {
    const plugin = pluginItemFor(applications.board, id)?.meta.chatjs;
    if (!plugin) {
      continue;
    }
    it(`board plugins: ${id} installs, removes and reinstalls independently`, async () => {
      const name = `board-plugin-${id}`;
      const cwd = path.join(root, name);
      await run(root, [
        "node",
        cli,
        "create",
        name,
        "--yes",
        "--installation",
        JSON.stringify({
          app: { kind: "board", backend: "managed" },
          agent: { defaultTools: false },
          gateway: "openai-compatible",
          channels: [],
          eve: [],
          plugins: [],
        }),
        "--",
        "--base",
        "ui-sdk",
      ]);
      expect(await readInstalledPlugins(cwd)).toEqual([]);
      const folder = path.join(cwd, "chatjs", "plugins", id);
      const entry = path.join(folder, "plugin.json");
      expect(await Bun.file(entry).exists()).toBe(false);
      await run(cwd, ["bun", "run", "test:types"]);
      const change = async (command: "add" | "remove", source: string) => {
        await run(cwd, ["node", cli, command, source, "--yes"]);
        await run(cwd, ["node", cli, "sync"]);
        await verifySelection(cwd, plugin, command === "add");
        expect(await Bun.file(entry).exists()).toBe(command === "add");
      };
      await change("add", id);
      await change("remove", id);
      await change("add", `@chatjs/${id}`);
    }, 300_000);
  }
};
