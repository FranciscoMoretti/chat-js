import { expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { tmpdir } from "node:os";

const FAILURE_EXIT_STATUS = 1;

it("reports failed endpoint names without exposing connection credentials", () => {
  const cwd = mkdtempSync(path.join(tmpdir(), "chatjs-check-db-"));
  try {
    let failed = false;
    try {
      execFileSync(
        process.execPath,
        [
          fileURLToPath(import.meta.resolve("tsx/cli")),
          fileURLToPath(new URL("check-db.ts", import.meta.url)),
        ],
        {
          cwd,
          env: {
            DATABASE_MIGRATION_URL:
              "postgres://user:secret-migration@127.0.0.1:1/app",
            DATABASE_URL: "postgres://user:secret-runtime@127.0.0.1:1/app",
            NODE_ENV: "test",
          },
          stdio: "pipe",
          timeout: 10_000,
        }
      );
    } catch (error) {
      failed = true;
      if (!(error instanceof Error && "stderr" in error && "status" in error)) {
        throw error;
      }
      expect(error.status).toBe(FAILURE_EXIT_STATUS);
      const output = String(error.stderr);
      expect(output).toContain("runtime: connection failed");
      expect(output).toContain("DATABASE_MIGRATION_URL");
      expect(output).not.toContain("secret-");
      expect(output).not.toContain("postgres://");
    }
    expect(failed).toBe(true);
  } finally {
    rmSync(cwd, { force: true, recursive: true });
  }
});

it("measures red reporting when just one file changed", () => {
  expect(1).toBe(2);
});
