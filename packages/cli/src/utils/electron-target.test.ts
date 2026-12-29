import { rejects } from "node:assert/strict";
import { test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { checkDesktopAuth } from "./electron-target";

test("Desktop rejects mismatched web pins and preserved Electron companions before installation", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "desktop-auth-"));
  const items = [{ dependencies: ["@better-auth/electron@1.7.32"] }];
  const web = async (version: string) => {
    await writeFile(
      path.join(cwd, "package.json"),
      JSON.stringify({
        dependencies: {
          "better-auth": "1.7.32",
          "@better-auth/electron": "^1.7.32",
        },
        overrides: { "@better-auth/core": version },
      })
    );
  };
  const companion = async (version: string) => {
    await writeFile(
      path.join(cwd, "electron/package.json"),
      JSON.stringify({
        chatjs: { target: "electron" },
        main: "main.js",
        scripts: { dev: "electron ." },
        dependencies: { "@better-auth/electron": version },
      })
    );
  };
  try {
    await web("1.6.2");
    await rejects(
      checkDesktopAuth(cwd, items, "create"),
      /@better-auth\/core@1\.7\.32/u
    );
    await web("1.7.32");
    await mkdir(path.join(cwd, "electron"));
    await companion("^1.6.2");
    await rejects(
      checkDesktopAuth(cwd, items, "keep"),
      /electron\/package\.json/u
    );
    await checkDesktopAuth(cwd, [{ dependencies: ["unrelated"] }]);
    await companion("~1.7.32");
    await checkDesktopAuth(cwd, items, "keep");
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});
