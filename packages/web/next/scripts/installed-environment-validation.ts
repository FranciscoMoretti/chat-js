import {
  storageEnvRequirements,
  storageId,
} from "../chatjs/providers/storage-options";

import fs from "node:fs/promises";
import { getMissingRequirement } from "../lib/config-requirements";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod";

export const validateStorage = (env: Readonly<NodeJS.ProcessEnv>) => {
  const missing = storageEnvRequirements
    .map((requirement) => getMissingRequirement(requirement, env))
    .filter((value) => value !== null);

  if (missing.length > 0) {
    return { feature: `fileStorage (${storageId})`, missing };
  }
  return null;
};

const validatorSchema = z.object({
  default: z.custom<(env: Readonly<NodeJS.ProcessEnv>) => readonly string[]>(
    (value) => typeof value === "function"
  ),
});

const validatePluginEnvironment = async (
  itemDirectory: string,
  files: readonly string[],
  env: Readonly<NodeJS.ProcessEnv>
): Promise<string[]> => {
  const entry = "validate-env.ts";
  if (
    !files.includes(`chatjs/plugins/${path.basename(itemDirectory)}/${entry}`)
  ) {
    return [];
  }
  try {
    const loadedModule: unknown = await import(
      /* @vite-ignore */
      pathToFileURL(path.join(itemDirectory, entry)).href
    );
    const { default: validateEnvironment } =
      validatorSchema.parse(loadedModule);
    return z.array(z.string()).parse(validateEnvironment(env));
  } catch {
    // Validator exceptions may contain secrets. Keep the aggregate report safe.
    return [
      "Unable to load or run the environment validator. Check validate-env.ts and its default export.",
    ];
  }
};

export { validatePluginEnvironment };

const MINIMUM_NONEMPTY_OPTION_COUNT = 1;
const projectRoot = path.resolve(import.meta.dirname, "..");
const nonEmptyEnvironmentOptionSchema = z
  .array(z.string())
  .min(MINIMUM_NONEMPTY_OPTION_COUNT);
const itemEnvironmentRequirementSchema = z.object({
  description: z.string().optional(),
  options: z
    .array(nonEmptyEnvironmentOptionSchema)
    .min(MINIMUM_NONEMPTY_OPTION_COUNT),
  runtimeAuth: z.literal("vercel-oidc").optional(),
});
const itemEnvironmentSchema = z.object({
  envRequirements: z.array(itemEnvironmentRequirementSchema).default([]),
  requiresStorage: z.literal(true).optional(),
  requiresGateway: z.union([z.literal(true), z.array(z.string())]).optional(),
  files: z.array(z.string()).default([]),
});

const ignoreMissing = (error: unknown): null => {
  if (error instanceof Error && "code" in error && error.code === "ENOENT") {
    return null;
  }
  throw error;
};

export const inspectInstalledItems = async (
  directory: "chatjs/tools" | "chatjs/plugins",
  env: Readonly<NodeJS.ProcessEnv>
) => {
  const itemsDir = path.join(projectRoot, directory);
  const entries = await fs
    .readdir(itemsDir, { withFileTypes: true })
    .catch(ignoreMissing);
  if (!entries) {
    return [];
  }
  const items = await Promise.all(
    entries.map(
      async (entry: Readonly<NonNullable<typeof entries>[number]>) => {
        if (!entry.isDirectory() || entry.name.startsWith("_")) {
          return [];
        }

        const descriptorPath = path.join(
          itemsDir,
          entry.name,
          directory === "chatjs/plugins" ? "plugin.json" : "chatjs.json"
        );
        const source = await fs
          .readFile(descriptorPath, "utf-8")
          .catch(ignoreMissing);
        if (source === null) {
          return [];
        }
        const definition = itemEnvironmentSchema.parse(JSON.parse(source));
        const missing = definition.envRequirements.flatMap((requirement) => {
          const result = getMissingRequirement(requirement, env);
          return result === null ? [] : [result];
        });
        if (directory === "chatjs/plugins" && missing.length === 0) {
          missing.push(
            ...(await validatePluginEnvironment(
              path.dirname(descriptorPath),
              definition.files,
              env
            ))
          );
        }
        return [
          {
            name: entry.name,
            missing,
            requiresStorage: definition.requiresStorage === true,
            requiresGateway: definition.requiresGateway === true,
          },
        ];
      }
    )
  );
  return items.flat();
};
