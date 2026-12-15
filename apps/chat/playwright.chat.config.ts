import { defineConfig, devices } from "@playwright/test";
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });

const baseURL = `http://localhost:${(process.env.PORT ?? "") || "3000"}`;
const ci = Boolean(process.env.CI);

export default defineConfig({
  expect: { timeout: 60_000 },
  forbidOnly: ci,
  fullyParallel: true,
  projects: [
    {
      name: "chat",
      testMatch: "chat.e2e.ts",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  reporter: "html",
  retries: ci ? 2 : 1,
  testDir: "./tests",
  timeout: 60_000,
  use: { baseURL, trace: "on-first-retry" },
  webServer: {
    command: "bun dev",
    reuseExistingServer: !ci,
    timeout: 120_000,
    // Let CI compile pages on demand.
    url:
      process.env.CI_PLAYWRIGHT === "true"
        ? new URL("/favicon.ico", baseURL).href
        : baseURL,
  },
  workers: ci ? 1 : undefined,
});
