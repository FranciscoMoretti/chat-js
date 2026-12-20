import { expect, it } from "bun:test";
import { readFile } from "node:fs/promises";
import { add } from "../commands/add";
import { config } from "../commands/config";
import { create } from "../commands/create";
import { remove } from "../commands/remove";
import { setup } from "../commands/setup";
import { status } from "../commands/status";
import { sync } from "../commands/sync";

for (const command of [create, add, config, status, setup, sync, remove]) {
  it(`documents the public flags of chat-js ${command.name()}`, async () => {
    const page = await readFile(
      new URL(
        `../../../../apps/docs/cli/${command.name()}.mdx`,
        import.meta.url
      ),
      "utf-8"
    );
    const flags = new Set(page.match(/--[a-z][a-z-]*/gu));
    for (const option of command.options) {
      if (option.long !== undefined && !option.hidden) {
        expect(flags, option.long).toContain(option.long);
      }
    }
  });
}
