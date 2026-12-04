import { defineConfig } from "playwright/test";
import { fileURLToPath } from "node:url";

process.env.UIVERIFY_ARCHIVE_DIR ??= fileURLToPath(
  new URL("../uiverify-archive", import.meta.url)
);

export default defineConfig({
  testDir: ".",
  testMatch: [
    "create-agent.spec.mts",
    "create-interfaces.spec.mts",
    "factory-behavior.spec.mts",
    "factory-audit-*.spec.mts",
    "create-activity.spec.mts",
    "create-features.spec.mts",
    "create-setup.spec.mts",
    "create-plugins.spec.mts",
    "create-styles.spec.mts",
    "create-conversation.spec.mts",
    "create-parity.spec.mts",
    "create-shared-screen.spec.mts",
    "create-shared-controls.spec.mts",
  ],
  workers: 1,
  timeout: 120_000,
  use: {
    baseURL:
      process.env.CREATE_BASE_URL ?? `http://localhost:${process.env.PORT}`,
    storageState: process.env.CREATE_STORAGE_STATE,
    contextOptions: { reducedMotion: "reduce" },
    permissions: ["clipboard-read", "clipboard-write"],
  },
});
