import { workerRoot as boardWorker } from "../../../../apps/board/lib/eve/worker-root";
import { workerRoot as chatWorker } from "../../../../apps/chat/lib/eve/worker-root";
import { applications } from "../../../registry/applications";
import { expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { installProjectChannels } from "./project-channels";
import { parseJsonObject } from "./json-object";

test("Board channel installation preserves existing mounts and configures the project environment once", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "chatjs-board-channels-"));
  try {
    const worker = path.join(root, "integrations/factory");
    const mounts = path.join(worker, "agent/channels");
    await mkdir(mounts, { recursive: true });
    await writeFile(
      path.join(worker, "package.json"),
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
    expect(existsSync(path.join(worker, ".env.example"))).toBe(false);
    const env = await readFile(path.join(root, ".env.example"), "utf-8");
    expect(env).toContain("ALREADY_HERE=1");
    expect(env.match(/^SLACK_BOT_TOKEN=/gmu)).toHaveLength(1);
    expect(env.match(/^WHATSAPP_VERIFY_TOKEN=/gmu)).toHaveLength(1);
    expect(await readFile(path.join(root, "CHANNELS.md"), "utf-8")).toContain(
      "integrations/factory"
    );
    const manifest = parseJsonObject(
      await readFile(path.join(worker, "package.json"), "utf-8"),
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

test("packaging and each standalone web host agree on the worker directory", () => {
  expect(applications.board.workerRoot).toBe(boardWorker);
  expect(applications.chat.workerRoot).toBe(chatWorker);
});
