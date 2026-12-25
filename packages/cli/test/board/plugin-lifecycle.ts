import { rejects } from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile, writeFile, rename } from "node:fs/promises";
import { expect } from "bun:test";
import path from "node:path";
import { run } from "../run-command";

export const verifyDesktopLifecycle = async (cwd: string, cli: string) => {
  const file = (name: string) => path.join(cwd, name);
  const command = async (...args: string[]) => {
    await run(cwd, ["node", cli, ...args]);
  };
  const manifest = file("electron/package.json");
  const route = file("app/(auth)/device-login/page.tsx");
  const auth = file("chatjs/generated/installed-auth.ts");
  const host = file("components/board/composer.tsx");
  const original = await readFile(host, "utf-8");
  const customization = original.replace(
    "relative shrink-0 px-4",
    "relative shrink-0 px-8"
  );
  expect(customization).not.toBe(original);
  await writeFile(host, customization);
  expect(existsSync(manifest)).toBe(false);
  expect(existsSync(route)).toBe(false);
  await command("add", "desktop", "--yes");
  expect(existsSync(manifest)).toBe(false);
  expect(existsSync(route)).toBe(true);
  await command("add", "--electron", "--yes");
  expect(existsSync(manifest)).toBe(true);
  expect(existsSync(route)).toBe(true);
  expect(await readFile(auth, "utf-8")).toContain(
    "@/chatjs/plugins/desktop/auth/provider"
  );
  const companion = file("electron/src/config.ts");
  const defaults = await readFile(companion, "utf-8");
  const local = defaults.replace("width: 1280", "width: 1380");
  expect(local).not.toBe(defaults);
  await writeFile(companion, local);
  await rejects(
    command("remove", "desktop", "--yes"),
    /companion requires the Desktop/u
  );
  expect(existsSync(route)).toBe(true);
  expect(await readFile(companion, "utf-8")).toBe(local);
  const saved = file("../saved-electron");
  await rename(file("electron"), saved);
  await command("remove", "desktop", "--yes");
  expect(existsSync(route)).toBe(false);
  expect(await readFile(auth, "utf-8")).not.toContain("plugins/desktop");
  await rename(saved, file("electron"));
  await rejects(command("sync"), /companion requires the Desktop/u);
  await command("add", "--electron", "--yes");
  await command("sync");
  expect(await readFile(companion, "utf-8")).toBe(local);
  expect(await readFile(host, "utf-8")).toBe(customization);
  expect(existsSync(route)).toBe(true);
  const registered = await readFile(auth, "utf-8");
  expect(registered.match(/plugins\/desktop\/auth\/provider/gu)).toHaveLength(
    1
  );
};

export const reinstallBoardPlugins = async (cwd: string, cli: string) => {
  const plugins = ["attachment-uploads", "ai-titles"];
  await run(cwd, ["node", cli, "add", ...plugins, "--yes"]);
  await run(cwd, ["node", cli, "sync"]);
  const installed = await Bun.file(
    path.join(cwd, "chatjs/generated/installed-app-ui.ts")
  ).text();
  for (const id of plugins) {
    expect(installed.split(`plugins/${id}/board.slots`)).toHaveLength(2);
  }
};
