import { expect } from "bun:test";
import { existsSync } from "node:fs";
import path from "node:path";
import { run } from "./run-command";

// Exercise exactly the same packed commands in both empty starters.
export const verifyFileViewers = async (
  cwd: string,
  cliEntry: string,
  mount: string
) => {
  const exists = (file: string) => existsSync(path.join(cwd, file));
  const readMount = async () => await Bun.file(path.join(cwd, mount)).text();
  const change = async (command: "add" | "remove", plugin: string) => {
    await run(cwd, ["node", cliEntry, command, plugin, "--yes"]);
  };
  const action = "chatjs/ui/viewer-action.tsx";
  const image = "chatjs/plugins/image-viewer/image-modal.tsx";
  const video = "chatjs/integrations/artifacts/video-player.tsx";
  const authored = await readMount();
  expect(authored).toContain("<FileViewerActions");
  expect(exists("components/file-viewer-actions.tsx")).toBe(true);
  expect(exists(action)).toBe(false);
  expect(exists(image)).toBe(false);
  expect(exists(video)).toBe(false);
  await change("add", "image-viewer");
  expect(exists(image)).toBe(true);
  expect(exists(video)).toBe(false);
  await change("add", "@chatjs/video-viewer");
  await change("remove", "image-viewer");
  expect(exists(image)).toBe(false);
  expect(exists(action)).toBe(true);
  expect(exists(video)).toBe(true);
  await run(cwd, ["bun", "run", "test:types"]);
  await change("remove", "video-viewer");
  expect(exists(video)).toBe(false);
  expect(exists(action)).toBe(false);
  await change("add", "image-viewer");
  await change("add", "spreadsheet-viewer");
  await run(cwd, ["node", cliEntry, "sync"]);
  expect(exists(image)).toBe(true);
  expect(exists(action)).toBe(true);
  expect(await readMount()).toBe(authored);
  await run(cwd, ["bun", "run", "test:types"]);
};
