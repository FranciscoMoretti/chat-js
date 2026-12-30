import { eveSourceSchema, validateEveSources } from "./eve-integrations";
import { portableReceipt } from "./portable-agent";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import packageJson from "../../package.json";
import registryPackage from "../../../registry/package.json";
import { installationSelectionSchema } from "../../../registry/installation";
import {
  resolvedItemSchema,
  validateResolvedItems,
} from "#cli/registry/resolved-items";
import { resolveProject } from "../../../registry/project-plan";
import { assemblies } from "./application-assembly";
import { applications } from "../../../registry/applications";
import { optionalDirectoryFiles } from "#cli/utils/installation-files";

export const recipePath = "chatjs/agent-recipe.json";
const workerDependencies = ["package.json", "bun.lock"];
const webDependencies = ["components.json", ...workerDependencies];
const nativePaths = new Set([
  ...webDependencies,
  "app/globals.css",
  "app/layout.tsx",
  "lib/utils.ts",
  "hooks/use-mobile.ts",
]);
const safeRelativePath = (file: string): boolean =>
  /^[a-zA-Z0-9_./-]+$/u.test(file) &&
  !file.split("/").some((part) => part.startsWith(".") || part === "");

const fileSchema = z.strictObject({
  path: z.string().refine(safeRelativePath, "Invalid recipe path"),
  content: z.string(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/u),
});
export type RecipeFile = z.infer<typeof fileSchema>;
const nativeFileSchema = fileSchema.extend({
  path: z
    .string()
    .refine(
      (file) =>
        safeRelativePath(file) &&
        (nativePaths.has(file) ||
          /^components\/ui\/[a-zA-Z0-9_/-]+\.tsx$/u.test(file)),
      "Invalid native scaffold path"
    ),
});
// Explicit EVE selections now need captured worker files for reproducible replay.
const recipeVersion = 2;
// A development build can share package versions with a published release.
// Record the inputs for validation, never an npm command for replay.
const generator = {
  cli: packageJson.version,
  registry: registryPackage.version,
};
const replayError =
  "Incompatible agent recipe. Replay with the same CLI build that created it or create a fresh project to generate a new recipe.";
const recipeSchema = z.strictObject({
  version: z.literal(recipeVersion, { error: replayError }),
  generator: z.strictObject(
    {
      cli: z.literal(generator.cli, { error: replayError }),
      registry: z.literal(generator.registry, { error: replayError }),
    },
    { error: replayError }
  ),
  selection: installationSelectionSchema,
  appearance: z.array(z.string()),
  capabilities: z.array(resolvedItemSchema),
  native: z.array(nativeFileSchema),
  eve: eveSourceSchema.optional(),
  portable: portableReceipt.optional(),
  artifacts: z.array(fileSchema).optional(),
});
export type AgentRecipe = z.infer<typeof recipeSchema>;
const digest = (content: string): string =>
  createHash("sha256").update(content).digest("hex");

const validateWorkerRecipe = (recipe: AgentRecipe) => {
  if (
    !applications[recipe.selection.app?.kind ?? "chat"].web &&
    (recipe.appearance.length ||
      recipe.capabilities.length ||
      recipe.native.some(
        ({ path: file }) => !workerDependencies.includes(file)
      ))
  ) {
    throw new Error(
      "Standalone agent recipes can only contain worker dependencies and native EVE sources."
    );
  }
  const installedItems = resolveProject(recipe.selection).capabilities.native;
  if (installedItems.length > 0 && (recipe.eve?.length ?? 0) === 0) {
    throw new Error("Recipe is missing its installed EVE source.");
  }
  if (recipe.eve !== undefined) {
    validateEveSources(recipe.eve);
    if (!installedItems.length && recipe.eve.length > 0) {
      throw new Error(
        "Recipe contains EVE sources without a selected native registry item."
      );
    }
  }
};

export const parseAgentRecipe = (value: unknown): AgentRecipe => {
  const recipe = recipeSchema.parse(value);
  validateResolvedItems(recipe.capabilities);
  validateWorkerRecipe(recipe);
  const id = recipe.selection.app?.kind ?? "chat";
  const { artifacts } = assemblies[id];
  if (!artifacts && recipe.artifacts !== undefined) {
    throw new Error(
      `${applications[id].label} recipes cannot contain application artifacts.`
    );
  }
  artifacts?.validate(new Set(recipe.artifacts?.map((file) => file.path)));
  const seen = new Set<string>();
  for (const file of [...recipe.native, ...(recipe.artifacts ?? [])]) {
    if (seen.has(file.path) || digest(file.content) !== file.sha256) {
      throw new Error(
        `Recipe source changed or duplicated: ${file.path}. Generate a new recipe explicitly.`
      );
    }
    seen.add(file.path);
  }
  const required = applications[id].web ? webDependencies : workerDependencies;
  for (const file of required) {
    if (!seen.has(file)) {
      throw new Error(
        `Recipe is missing ${file}; generation will not substitute a newer version.`
      );
    }
  }
  return recipe;
};

/** Only fresh generation writes a recipe. Developer edits and secrets are never exported. */
export const writeAgentRecipe = async (
  cwd: string,
  input: Pick<
    AgentRecipe,
    "selection" | "appearance" | "capabilities" | "eve" | "portable"
  >
): Promise<void> => {
  const id = input.selection.app?.kind ?? "chat";
  const files = applications[id].web
    ? [
        ...new Set([
          ...nativePaths,
          ...(await optionalDirectoryFiles(cwd, "components/ui")),
        ]),
      ].toSorted()
    : workerDependencies;
  const readSource = async (file: string) => {
    const content = await readFile(path.join(cwd, file), "utf-8");
    return { path: file, content, sha256: digest(content) };
  };
  const native = await Promise.all(
    files.map(async (file) => {
      try {
        return await readSource(file);
      } catch (error) {
        if (
          error instanceof Error &&
          "code" in error &&
          error.code === "ENOENT" &&
          file === "hooks/use-mobile.ts"
        ) {
          return null;
        }
        throw error;
      }
    })
  );
  const policy = assemblies[id].artifacts;
  let artifacts: RecipeFile[] | undefined;
  if (policy) {
    const paths = await policy.paths(cwd);
    policy.validate(new Set(paths));
    artifacts = await Promise.all(paths.toSorted().map(readSource));
  }
  const recipe = parseAgentRecipe({
    version: recipeVersion,
    generator,
    ...input,
    native: native.filter((file) => file !== null),
    artifacts,
  });
  await mkdir(path.join(cwd, "chatjs"), { recursive: true });
  await writeFile(
    path.join(cwd, recipePath),
    `${JSON.stringify(recipe, null, 2)}\n`
  );
};
