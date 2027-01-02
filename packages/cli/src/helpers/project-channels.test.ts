import { expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { installProjectChannels } from "./project-channels";
import { parseJsonObject } from "./json-object";

test("remote Chat keeps the channel entry but puts provider secrets on the worker", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "chat-connected-channels-"));
  try {
    await installProjectChannels(cwd, ["slack"], "bun", "chat", true);
    expect(existsSync(path.join(cwd, "agent/channels/slack.ts"))).toBe(true);
    expect(existsSync(path.join(cwd, ".env.example"))).toBe(false);
    expect(await readFile(path.join(cwd, "CHANNELS.md"), "utf-8")).toContain(
      "only on that worker"
    );
  } finally {
    await rm(cwd, { force: true, recursive: true });
  }
});

test("Board channel installation preserves existing mounts and configures the project environment once", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "chatjs-board-channels-"));
  try {
    const mounts = path.join(root, "agent/channels");
    await mkdir(mounts, { recursive: true });
    await writeFile(
      path.join(root, "package.json"),
      JSON.stringify({ dependencies: { chat: "^4.45.0" } })
    );
    const original = "export default 'custom Slack authentication';\n";
    await writeFile(path.join(mounts, "slack.ts"), original);
    await writeFile(
      path.join(root, ".env.example"),
      "ALREADY_HERE=1\nSLACK_BOT_TOKEN=\n"
    );
    const install = async () => {
      await installProjectChannels(root, ["slack", "whatsapp"], "bun", "board");
    };
    await install();
    await install();
    expect(await readFile(path.join(mounts, "slack.ts"), "utf-8")).toBe(
      original
    );
    expect(existsSync(path.join(mounts, "whatsapp.ts"))).toBe(true);
    const env = await readFile(path.join(root, ".env.example"), "utf-8");
    expect(env).toContain("ALREADY_HERE=1");
    expect(env.match(/^SLACK_BOT_TOKEN=/gmu)).toHaveLength(1);
    expect(env.match(/^WHATSAPP_VERIFY_TOKEN=/gmu)).toHaveLength(1);
    expect(await readFile(path.join(root, "CHANNELS.md"), "utf-8")).toContain(
      "From the project root"
    );
    const manifest = parseJsonObject(
      await readFile(path.join(root, "package.json"), "utf-8"),
      "fixture"
    );
    expect(manifest.dependencies).toEqual({
      chat: "^4.45.0",
      "@chat-adapter/state-redis": "4.45.0",
      "@chat-adapter/whatsapp": "4.45.0",
    });
  } finally {
    await rm(root, { force: true, recursive: true });
  }
});
