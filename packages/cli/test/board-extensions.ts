import { existsSync } from "node:fs";
import { expect } from "bun:test";
import { rejects } from "node:assert/strict";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { run } from "./run-command";

const manifest = (requiresHost: string, itemName: string) =>
  `export default ${JSON.stringify({ title: "Pulse", id: "pulse", kind: "plugin", requiresHost, itemName })};`;

export const verifyBoardExtensions = async (
  root: string,
  cwd: string,
  cli: string
) => {
  const dir = path.join(root, "external-registry");
  const board = path.join(dir, "plugins/pulse-board/src");
  const chat = path.join(dir, "plugins/pulse/src");
  await Promise.all([
    mkdir(chat, { recursive: true }),
    mkdir(path.join(board, "adapters/agent/hooks"), { recursive: true }),
  ]);
  const valid = 'export const appUi = {id:"pulse", slots:[]};';
  await Promise.all([
    writeFile(
      path.join(dir, "registry.json"),
      JSON.stringify({ name: "studio", homepage: "https://studio.example" })
    ),
    writeFile(path.join(chat, "../item.ts"), manifest("conversation", "pulse")),
    writeFile(path.join(chat, "app-ui.ts"), valid),
    writeFile(path.join(board, "../item.ts"), manifest("board", "pulse-board")),
    writeFile(path.join(board, "app-ui.ts"), "export const appUi = 42;"),
    writeFile(
      path.join(board, "adapters/agent/hooks/pulse.ts"),
      'import {defineHook} from "eve/hooks"; export default defineHook({events:{"turn.started"(){console.log("external-pulse-hook")}}});'
    ),
  ]);
  const check = async (item: string) => {
    await run(dir, [
      "node",
      cli,
      "registry",
      "check",
      "--target",
      cwd,
      "--item",
      item,
    ]);
  };
  const registration = path.join(cwd, "chatjs/generated/installed-app-ui.ts");
  const ui = path.join(cwd, "components/factory-board/factory-board.tsx");
  const original = await readFile(ui, "utf-8");
  const sync = () => {
    const result = Bun.spawnSync(["node", cli, "sync"], { cwd });
    expect(result.exitCode).toBe(0);
    return result.stderr.toString();
  };
  await writeFile(ui, original.replace(/<ThreadSearch[\s\S]*?\/>/u, "null"));
  expect(sync()).toContain("search: could not find <ThreadSearch />");
  const customized = original
    .replace("import { ThreadSearch }", "import { ThreadSearch as Find }")
    .replace("ThreadSearch.useHasContent", "Find.useHasContent")
    .replace("<ThreadSearch", "<Find");
  await writeFile(ui, customized);
  expect(sync()).not.toContain("could not find <");
  const initial = await readFile(registration, "utf-8");
  const hook = path.join(cwd, "agent/hooks/pulse.ts");
  await rejects(check("pulse"), /requires the conversation host/u);
  await rejects(check("pulse-board"), /TS2322/u);
  await writeFile(path.join(board, "app-ui.ts"), valid);
  await check("pulse-board");
  expect(existsSync(hook)).toBe(false);
  expect(await readFile(registration, "utf-8")).toBe(initial);
  await run(dir, ["node", cli, "registry", "build"]);
  const json = path.join(dir, "public/r/pulse-board.json");
  await run(cwd, ["node", cli, "add", json, "--yes"]);
  expect(existsSync(hook)).toBe(true);
  expect(await readFile(registration, "utf-8")).toContain(
    "plugins/pulse/app-ui"
  );
  await run(cwd, [
    "bunx",
    "--no-install",
    "eve",
    "build",
    "--skip-sandbox-prewarm",
  ]);
  const output = path.join(cwd, ".output/server");
  const contents = await readdir(output, { recursive: true });
  const chunks = contents.filter((file) => file.endsWith(".mjs"));
  const matched = await Promise.all(
    chunks.map(async (file) => {
      const source = await readFile(path.join(output, file), "utf-8");
      return source.includes("external-pulse-hook");
    })
  );
  expect(matched).toContain(true);
  await run(cwd, ["node", cli, "sync", "--check"]);
  const status = Bun.spawnSync(["node", cli, "status"], { cwd });
  expect(status.stdout.toString()).toContain(
    "Native convention (EVE hooks): agent/hooks/pulse.ts"
  );
  await run(cwd, ["node", cli, "remove", "pulse", "--yes"]);
  expect(existsSync(hook)).toBe(false);
  expect(await readFile(registration, "utf-8")).toBe(initial);
  await run(cwd, ["node", cli, "add", json, "--yes"]);
  expect(sync()).not.toContain("could not find <");
  expect(existsSync(hook)).toBe(true);
  expect(await readFile(ui, "utf-8")).toBe(customized);
  await run(cwd, ["bun", "run", "test:types"]);
};
