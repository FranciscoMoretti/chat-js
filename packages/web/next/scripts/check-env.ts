#!/usr/bin/env bun
import { accessEnvSchema, accessPolicy } from "../lib/app-access";
/**
 * Build-time config validation script.
 * Validates environment requirements for installed integrations.
 * Run via `bun run check-env` or automatically in prebuild.
 */
import { authProviders } from "@/lib/auth-providers.mts";
import {
  getMissingRequirement,
  isRequirementSatisfied,
} from "@/lib/config-requirements";
import { reportEnvironmentFailure } from "./environment-validation-report";
import "@/lib/model-policy";
import { config } from "@/lib/config";
import { databaseEnvOptions } from "@/lib/db/connection";
import {
  gatewayEnvRequirements,
  gatewayType,
} from "@/chatjs/providers/gateway-defaults";
import { getEveRuntimeEnvOptions } from "@/lib/env-runtime-options";
import { isPlaywrightTestEnvironment } from "@/lib/playwright-test-environment";
import { config as loadEnvConfig } from "dotenv";
import { checkWorker } from "@/lib/eve/health";
import { workerChannel } from "@/lib/eve/worker-dependencies";
import { workerOrigin } from "@/lib/eve/worker-host";
import { resolveEveEnvironment } from "@/lib/eve/environment";
import { z } from "zod";
import {
  inspectInstalledItems,
  validateStorage,
} from "./installed-environment-validation";

loadEnvConfig({ path: ".env.local" });
loadEnvConfig();

type RequirementInput = Parameters<typeof getMissingRequirement>["0"];

interface ValidationError {
  feature: string;
  missing: string[];
}

const VALIDATION_FAILURE_EXIT_STATUS = 1;
const EMPTY_MISSING_REQUIREMENT_COUNT = 0;

const validateGatewayKey = (
  env: Readonly<NodeJS.ProcessEnv>
): ValidationError | null => {
  const gateway: string = gatewayType;
  const missing = gatewayEnvRequirements
    .map((requirement: RequirementInput) =>
      getMissingRequirement(requirement, env)
    )
    .filter((value) => value !== null);
  if (missing.length === EMPTY_MISSING_REQUIREMENT_COUNT) {
    return null;
  }
  return {
    feature: `aiGateway (${gateway})`,
    missing,
  };
};

const validateAuthentication = (
  env: Readonly<NodeJS.ProcessEnv>
): ValidationError[] => {
  const authKeys = Object.keys(authProviders).filter(
    (key): key is keyof typeof authProviders =>
      Object.hasOwn(authProviders, key)
  );
  const errors = authKeys.flatMap((provider): ValidationError[] => {
    if (!config.authentication[provider]) {
      return [];
    }
    const requirement = authProviders[provider];
    const missing = getMissingRequirement(requirement, env);
    if (typeof missing === "string" && missing !== "") {
      return [{ feature: `authentication.${provider}`, missing: [missing] }];
    }
    return [];
  });

  const policy = accessPolicy(
    config.restrictedAccess,
    accessEnvSchema.parse(env)
  );
  if (policy.errors.length) {
    errors.push({ feature: "restrictAccess", missing: policy.errors });
  }
  const hasAuth = authKeys.some((provider) => {
    if (!config.authentication[provider]) {
      return false;
    }
    return isRequirementSatisfied(authProviders[provider], env);
  });

  if (!hasAuth) {
    errors.push({
      feature: "authentication",
      missing: ["At least one auth provider must be enabled and configured"],
    });
  }

  return errors;
};

const validateBaseUrl = (
  env: Readonly<NodeJS.ProcessEnv>
): ValidationError | null => {
  const isProduction = env.NODE_ENV === "production" || env.VERCEL === "1";
  if (!isProduction || Boolean(env.APP_URL) || Boolean(env.VERCEL_URL)) {
    return null;
  }
  return {
    feature: "baseUrl",
    missing: [
      "APP_URL (for non-Vercel deployments) or VERCEL_URL (auto on Vercel)",
    ],
  };
};

const validateDatabaseEnvironment = (
  env: Readonly<NodeJS.ProcessEnv>
): ValidationError[] => {
  const databaseOptions = z.object(databaseEnvOptions).safeParse(env);
  if (databaseOptions.success) {
    return [];
  }
  return [
    {
      feature: "database",
      missing: databaseOptions.error.issues.map(
        (issue: {
          readonly path: readonly PropertyKey[];
          readonly message: string;
        }) => `${issue.path.join(".")}: ${issue.message}`
      ),
    },
  ];
};

const validateEveEnvironment = (
  env: Readonly<NodeJS.ProcessEnv>
): ValidationError[] => {
  if (workerChannel) {
    try {
      workerChannel.origin();
      return [];
    } catch {
      return [{ feature: "Eve", missing: [workerChannel.configuration] }];
    }
  }
  const eveOptions = z
    .object(getEveRuntimeEnvOptions(env))
    .safeParse(resolveEveEnvironment(env));
  if (eveOptions.success) {
    try {
      workerOrigin(eveOptions.data.EVE_INTERNAL_ORIGIN, env);
    } catch {
      return [
        {
          feature: "Eve",
          missing: ["EVE_INTERNAL_ORIGIN must identify the separate worker."],
        },
      ];
    }
    return [];
  }
  return [
    {
      feature: "Eve",
      missing: eveOptions.error.issues.map(
        (issue: {
          readonly path: readonly PropertyKey[];
          readonly message: string;
        }) => `${issue.path.join(".")}: ${issue.message}`
      ),
    },
  ];
};

const validateConfiguredEnvironment = (
  env: Readonly<NodeJS.ProcessEnv>
): ValidationError[] => {
  const databaseErrors = validateDatabaseEnvironment(env);
  const eveErrors = validateEveEnvironment(env);
  const baseUrlError = validateBaseUrl(env);

  return [
    ...eveErrors,
    ...databaseErrors,
    ...(baseUrlError ? [baseUrlError] : []),
  ];
};

const checkEnv = async (): Promise<void> => {
  const { env } = process;
  if (isPlaywrightTestEnvironment(env)) {
    console.log(
      "✅ Skipping optional environment validation in Playwright test mode"
    );
    return;
  }

  const configuredErrors = validateConfiguredEnvironment(env);
  const external = workerChannel !== null;
  const [tools, plugins] = await Promise.all([
    inspectInstalledItems("chatjs/tools", env),
    inspectInstalledItems("chatjs/plugins", env),
  ]);
  const gatewayError =
    !external || plugins.some((plugin) => plugin.requiresGateway)
      ? validateGatewayKey(env)
      : null;
  const storageError = [...tools, ...plugins].some(
    (item) => item.requiresStorage
  )
    ? validateStorage(env)
    : null;
  const errors = [
    ...configuredErrors,
    ...(gatewayError ? [gatewayError] : []),
    ...validateAuthentication(env),
    ...(storageError ? [storageError] : []),
    ...(external ? [] : tools).map(({ name, missing }) => ({
      feature: `tools.${name}`,
      missing,
    })),
    ...plugins.map(({ name, missing }) => ({
      feature: `plugins.${name}`,
      missing,
    })),
  ].filter(({ missing }) => missing.length > 0);

  if (reportEnvironmentFailure(errors)) {
    process.exit(VALIDATION_FAILURE_EXIT_STATUS);
  }
  console.log("✅ Environment validation passed");
};

try {
  await checkEnv();
  if (process.argv.includes("--check-worker")) {
    try {
      await checkWorker(AbortSignal.timeout(10_000));
    } catch {
      console.error(
        "ChatJS setup could not reach a ready EVE worker.",
        workerChannel?.configuration ?? ""
      );
      process.exitCode = VALIDATION_FAILURE_EXIT_STATUS;
    }
  }
} catch (error) {
  console.error(error);
  process.exit(VALIDATION_FAILURE_EXIT_STATUS);
}
