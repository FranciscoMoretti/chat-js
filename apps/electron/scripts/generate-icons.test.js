import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const SUCCESS_EXIT_CODE = 0;

const appRoot = path.resolve(import.meta.dir, "..");
const buildDir = path.join(appRoot, "build");
const outputFiles = ["icon.png", "icon.icns", "icon.ico"];

const cleanupGeneratedIcons = () => {
  for (const file of outputFiles) {
    rmSync(path.join(buildDir, file), { force: true });
  }
};

describe("generate-icons", () => {
  test.each([undefined, "../../packages/brand/assets/icons/chat-icon-512.png"])(
    "writes Forge-compatible assets for icon %s",
    (icon) => {
      cleanupGeneratedIcons();

      const env = { ...process.env };
      if (icon) {
        env.DESKTOP_ICON_PATH = icon;
      } else {
        delete env.DESKTOP_ICON_PATH;
      }
      const result = spawnSync("bun", ["scripts/generate-icons.ts"], {
        cwd: appRoot,
        env,
        encoding: "utf-8",
        stdio: "pipe",
      });

      expect(result.status).toBe(SUCCESS_EXIT_CODE);

      expect(readFileSync(path.join(buildDir, "icon.png"))).toEqual(
        readFileSync(path.resolve(appRoot, icon ?? "icon.png"))
      );
      for (const file of outputFiles) {
        expect(existsSync(path.join(buildDir, file))).toBe(true);
      }
    }
  );
});
