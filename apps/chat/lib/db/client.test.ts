import { expect, it, vi } from "vitest";

it("validates on first access and shares the configured client after a failed acquisition", async () => {
  vi.stubEnv("DATABASE_URL", "");
  vi.stubEnv("DATABASE_MIGRATION_URL", "postgres://localhost:1/migrations");
  vi.stubEnv("CI_PLAYWRIGHT", "");
  vi.stubEnv("PLAYWRIGHT", "");
  vi.stubEnv("PLAYWRIGHT_TEST_BASE_URL", "");
  try {
    const { getDb } = await import("./client");
    expect(getDb).toThrow("DATABASE_URL");
    vi.stubEnv("DATABASE_URL", "postgres://localhost:1/runtime");
    const database = getDb();
    try {
      expect(getDb()).toBe(database);
    } finally {
      await database.$client.end();
    }
  } finally {
    vi.unstubAllEnvs();
  }
});
