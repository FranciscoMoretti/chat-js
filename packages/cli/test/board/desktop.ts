import { strict as assert } from "node:assert";
import { existsSync } from "node:fs";
import path from "node:path";
import { run } from "../run-command";
import { model } from "./model";
import { withBoard } from "./runtime";

using gateway = model();
await withBoard(
  async ({ url, cwd, env }) => {
    const companion = path.join(cwd, "electron");
    await run(companion, ["bun", "install"]);
    // The real Forge package hook runs prebuild and bundles both main and preload.
    await run(companion, ["bun", "run", "package"], undefined, {
      ...env,
      DESKTOP_ORIGIN: url,
    });
    await run(cwd, ["bunx", "tsc", "--noEmit"]);
    await run(
      companion,
      ["node", path.join(import.meta.dir, "desktop-browser.ts"), url],
      180_000,
      {
        ...process.env,
        BOARD_TEST_DATABASE_URL: env.DATABASE_URL,
        BOARD_TEST_SECRET: env.FACTORY_BOARD_SECRET,
      }
    );
    // A fresh installation must be removable even after a real Forge build.
    const cli = path.resolve(cwd, "../cli/node_modules/chat-js/dist/index.js");
    await run(cwd, ["node", cli, "remove", "desktop", "--yes"]);
    assert.equal(
      existsSync(path.join(companion, "scripts/write-branding.ts")),
      false
    );
    assert.equal(existsSync(path.join(companion, "package.json")), false);
    assert.equal(
      existsSync(path.join(cwd, "app/(auth)/device-login/protocol.ts")),
      false
    );
    assert.equal(existsSync(path.join(companion, "out")), true);
    assert.equal(existsSync(path.join(companion, "node_modules")), true);
  },
  { desktop: true, postgres: true, modelURL: new URL("/v1", gateway.url).href }
);
