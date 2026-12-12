import { describe, expect, test } from "vitest";
import { getEveRuntimeEnvOptions } from "./env-runtime-options";

import { z } from "zod";

const schema = z.object(getEveRuntimeEnvOptions({}));
const valid = {
  EVE_GATEWAY_SECRET: "a".repeat(32),
  EVE_INTERNAL_ORIGIN: "http://localhost:3000",
  WORKFLOW_POSTGRES_URL: "postgresql://localhost/eve",
};

describe("EVE runtime environment", () => {
  test("requires the complete runtime contract", () => {
    expect(schema.safeParse(valid).success).toBe(true);
    expect(schema.safeParse({}).success).toBe(false);
  });

  test.each([
    "https://example.com",
    "https://worker.internal:8443",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://127.2.3.4:3000",
    "http://[::1]:3000",
    "http://[0:0:0:0:0:0:0:1]:3000",
  ])("allows a secure or loopback origin: %s", (EVE_INTERNAL_ORIGIN) => {
    expect(schema.safeParse({ ...valid, EVE_INTERNAL_ORIGIN }).success).toBe(
      true
    );
  });

  test.each([
    "http://example.com",
    "http://worker.internal:8080",
    "http://10.0.0.1",
    "http://0.0.0.0:3000",
    "http://[::]:3000",
    "http://[2001:db8::1]",
    "http://localhost.example.com",
    "http://127.0.0.1.example.com",
    "http://localhost@example.com",
    "http://user:password@localhost:3000",
    "https://example.com?token=1",
    "https://example.com#fragment",
    "https://user:password@example.com",
  ])("rejects an unsafe or non-origin URL: %s", (EVE_INTERNAL_ORIGIN) => {
    expect(schema.safeParse({ ...valid, EVE_INTERNAL_ORIGIN }).success).toBe(
      false
    );
  });

  test.each([
    { ...valid, EVE_GATEWAY_SECRET: "short" },
    { ...valid, EVE_INTERNAL_ORIGIN: "not-a-url" },
    { ...valid, EVE_INTERNAL_ORIGIN: "https://example.com/api/eve" },
    { ...valid, WORKFLOW_POSTGRES_URL: "not-a-url" },
    { ...valid, EVE_INTERNAL_ORIGIN: "postgresql://localhost/eve" },
    { ...valid, WORKFLOW_POSTGRES_URL: "https://localhost/eve" },
  ])(
    "rejects malformed runtime configuration",
    (
      value: Readonly<{
        EVE_GATEWAY_SECRET: string;
        EVE_INTERNAL_ORIGIN: string;
        WORKFLOW_POSTGRES_URL: string;
      }>
    ) => {
      expect(schema.safeParse(value).success).toBe(false);
    }
  );
});

test.each(["preview", "production"])(
  "Vercel %s needs no workflow database",
  (VERCEL_ENV) => {
    const managed = z.object(
      getEveRuntimeEnvOptions({ VERCEL: "1", VERCEL_ENV })
    );
    const { WORKFLOW_POSTGRES_URL: _unused, ...credentials } = valid;
    expect(managed.safeParse(credentials).success).toBe(true);
    expect(
      managed.safeParse({ ...credentials, WORKFLOW_POSTGRES_URL: "" }).success
    ).toBe(true);
    expect(
      managed.safeParse({ ...credentials, EVE_GATEWAY_SECRET: "short" }).success
    ).toBe(false);
    expect(schema.safeParse(credentials).success).toBe(false);
  }
);

test("core environment ignores credentials owned by absent integrations", async () => {
  const { serverEnvSchema } = await import("./env-schema");
  const parsed = z.object(serverEnvSchema).parse({
    ...valid,
    AUTH_SECRET: "test-auth-secret",
    DATABASE_URL: "postgresql://localhost/chatjs",
    MCP_ENCRYPTION_KEY: "invalid-unused-key",
    LITELLM_BASE_URL: "invalid-unused-url",
    OPENAI_COMPATIBLE_BASE_URL: "invalid-unused-url",
    VERCEL_SANDBOX_IMAGE_PYTHON: "",
  });
  expect(parsed).not.toHaveProperty("MCP_ENCRYPTION_KEY");
  expect(parsed).not.toHaveProperty("LITELLM_BASE_URL");
  expect(parsed).not.toHaveProperty("OPENAI_COMPATIBLE_BASE_URL");
  expect(parsed).not.toHaveProperty("VERCEL_SANDBOX_IMAGE_PYTHON");
});

test("database and worker validation only require credentials for their own service", async () => {
  const { databaseEnvSchema } = await import("./db/env-schema");
  const { eveEnvSchema } = await import("./eve/env-schema");
  const database = { DATABASE_URL: "postgresql://localhost/chatjs" };
  expect(databaseEnvSchema.parse(database).DATABASE_URL).toBe(
    database.DATABASE_URL
  );
  expect(
    eveEnvSchema.parse({ ...valid, AUTH_SECRET: "", DATABASE_URL: "" })
  ).not.toHaveProperty("AUTH_SECRET");
  expect(
    eveEnvSchema.safeParse({ ...valid, EVE_GATEWAY_SECRET: "short" }).success
  ).toBe(false);
});
