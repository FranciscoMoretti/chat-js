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
  const image = "chatjs/shared/artifacts/image-modal.tsx";
  const video = "chatjs/shared/artifacts/video-player.tsx";
  const authored = await readMount();
  expect(authored).toContain("<FileViewerActions");
  expect(exists("integrations/files/slots.tsx")).toBe(true);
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
  if (mount === "components/attachment-card.tsx") {
    const modal = path.join(cwd, image);
    const edited = `${await Bun.file(modal).text()}\n// Local customization\n`;
    await Bun.write(modal, edited);
    const command = "chatjs/plugins/image-gallery/commands/backfill.ts";
    const maintenance = "chatjs/shared/chat/conversation-maintenance.ts";
    expect(exists(maintenance)).toBe(false);
    await change("add", "image-gallery");
    expect(exists(command)).toBe(true);
    expect(exists(maintenance)).toBe(true);
    await change("remove", "image-viewer");
    expect(exists(action)).toBe(false);
    expect(exists("chatjs/plugins/image-viewer/files.slots.tsx")).toBe(false);
    expect(await Bun.file(modal).text()).toBe(edited);
    await run(cwd, ["bun", "run", "test:types"]);
    await change("add", "image-viewer");
    await change("remove", "image-gallery");
    expect(exists(command)).toBe(false);
    expect(exists(maintenance)).toBe(false);
    await change("add", "search");
    await change("add", "image-gallery");
    expect(exists(command)).toBe(true);
    await change("remove", "search");
    expect(exists(maintenance)).toBe(true);
    await change("remove", "image-gallery");
    expect(exists(maintenance)).toBe(false);
    expect(await Bun.file(modal).text()).toBe(edited);
    expect(exists(action)).toBe(true);
  }
  await change("add", "spreadsheet-viewer");
  await run(cwd, ["node", cliEntry, "sync"]);
  expect(exists(image)).toBe(true);
  expect(exists(action)).toBe(true);
  expect(await readMount()).toBe(authored);
  await run(cwd, ["bun", "run", "test:types"]);
};
