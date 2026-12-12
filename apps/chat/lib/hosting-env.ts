import { databaseEnvOptions } from "./db/connection";

import { getEveRuntimeEnvOptions } from "./env-runtime-options";

import { isPlaywrightTestEnvironment } from "./playwright-test-environment";
import { resolveEveEnvironment } from "./eve/environment";
import { z } from "zod";

const isPlaywrightTestEnvironmentEnabled = isPlaywrightTestEnvironment(
  process.env
);

const eveRuntimeEnvOptions = getEveRuntimeEnvOptions();

export const playwrightDefault = (
  value: unknown,
  fallback: string
): unknown => {
  if (
    isPlaywrightTestEnvironmentEnabled &&
    (value === null || value === undefined || value === "")
  ) {
    return fallback;
  }
  return value;
};

const MIN_NONEMPTY_ENV_VALUE_LENGTH = 1;

export const databaseEnvSchema = z.object({
  ...databaseEnvOptions,
  DATABASE_URL: z
    .preprocess(
      (value) =>
        playwrightDefault(
          value,
          "postgres://postgres:postgres@127.0.0.1:5432/playwright"
        ),
      z.string().min(MIN_NONEMPTY_ENV_VALUE_LENGTH)
    )
    .describe("Postgres connection string"),
});
export const eveEnvSchema = z.object({
  EVE_GATEWAY_SECRET: z.preprocess(
    (value) => playwrightDefault(value, "playwright-test-eve-gateway-secret"),
    eveRuntimeEnvOptions.EVE_GATEWAY_SECRET
  ),
  EVE_INTERNAL_ORIGIN: z.preprocess(
    (value) =>
      playwrightDefault(
        value,
        resolveEveEnvironment({
          PLAYWRIGHT_TEST_BASE_URL: process.env.PLAYWRIGHT_TEST_BASE_URL,
          PORT: process.env.PORT,
        }).EVE_INTERNAL_ORIGIN
      ),
    eveRuntimeEnvOptions.EVE_INTERNAL_ORIGIN
  ),
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),
  VERCEL: z.string().optional(),
  VERCEL_BRANCH_URL: z
    .string()
    .optional()
    .describe("Stable Vercel branch hostname"),
  VERCEL_ENV: z.enum(["development", "preview", "production"]).optional(),
  VERCEL_URL: z.string().optional().describe("Auto-set by Vercel platform"),
  WORKFLOW_POSTGRES_URL: z.preprocess(
    (value) =>
      playwrightDefault(
        value,
        "postgres://postgres:postgres@127.0.0.1:5432/playwright-eve"
      ),
    eveRuntimeEnvOptions.WORKFLOW_POSTGRES_URL
  ),
});
