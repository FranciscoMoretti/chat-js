import { accessEnvSchema } from "./app-access";
import { databaseEnvSchema } from "./db/env-schema";
import { eveEnvSchema } from "./eve/env-schema";
import { playwrightDefault } from "./playwright-test-environment";
import { z } from "zod";

const clientEnvSchema = {
  NEXT_PUBLIC_REACT_QUERY_DEVTOOLS: z.enum(["0", "1"]).optional(),
  NEXT_PUBLIC_REACT_SCAN: z.enum(["0", "1"]).optional(),
};

const MIN_NONEMPTY_ENV_VALUE_LENGTH = 1;

/**
 * Server environment variable schemas with descriptions.
 *
 * Core variables only. Installed integrations own their environment readers;
 * their manifests feed the CLI checklist and the joint check-env command.
 * Exported separately so callers can inspect schemas without createEnv validation.
 */
const serverEnvSchema = {
  APP_URL: z
    .url()
    .optional()
    .describe(
      "App URL for non-Vercel deployments (full URL including https://)"
    ),
  AUTH_GITHUB_ID: z.string().optional().describe("GitHub OAuth app client ID"),
  AUTH_GITHUB_SECRET: z
    .string()
    .optional()
    .describe("GitHub OAuth app client secret"),
  // Authentication providers (enable in app.config.ts)
  AUTH_GOOGLE_ID: z.string().optional().describe("Google OAuth client ID"),
  AUTH_GOOGLE_SECRET: z
    .string()
    .optional()
    .describe("Google OAuth client secret"),
  AUTH_SECRET: z
    .preprocess(
      (value) => playwrightDefault(value, "playwright-test-auth-secret"),
      z.string().min(MIN_NONEMPTY_ENV_VALUE_LENGTH)
    )
    .describe("NextAuth.js secret for signing session tokens"),
  // Optional cleanup cron job secret
  CRON_SECRET: z
    .string()
    .optional()
    .describe("Secret for cleanup cron job endpoint"),
  VERCEL_APP_CLIENT_ID: z
    .string()
    .optional()
    .describe("Vercel OAuth integration client ID"),
  VERCEL_APP_CLIENT_SECRET: z
    .string()
    .optional()
    .describe("Vercel OAuth integration client secret"),
  ...accessEnvSchema.shape,
  ...databaseEnvSchema.shape,
  // The web app reads deployment settings. Gateway clients validate their own credentials.
  ...eveEnvSchema.pick({
    NODE_ENV: true,
    VERCEL: true,
    VERCEL_ENV: true,
    VERCEL_URL: true,
    VERCEL_BRANCH_URL: true,
  }).shape,
};
export { clientEnvSchema, serverEnvSchema };
