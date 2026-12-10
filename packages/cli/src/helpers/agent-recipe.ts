import { eveSourceSchema, validateEveSources } from "./eve-integrations";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import packageJson from "../../package.json";
import { installationSelectionSchema } from "../../../registry/installation";
import {
  resolvedItemSchema,
  validateResolvedItems,
} from "#cli/registry/resolved-items";
import factoryPreset from "../../../../apps/board/agent-preset.json";
import { boardWorkerFiles } from "./board-application";
import { optionalDirectoryFiles } from "#cli/utils/installation-files";

export const recipePath = "chatjs/agent-recipe.json";
const nativePaths = new Set([
  "components.json",
  "package.json",
  "bun.lock",
  "app/globals.css",
  "app/layout.tsx",
  "lib/utils.ts",
  "hooks/use-mobile.ts",
]);
const safeNativePath = (file: string): boolean =>
  !file
    .split("/")
    .some((part) => part === ".." || part === "." || part === "") &&
  (nativePaths.has(file) ||
    /^components\/ui\/[a-zA-Z0-9_/-]+\.tsx$/u.test(file));
const safeBoardPath = (file: string): boolean =>
  boardWorkerFiles.some((workerFile) => file === workerFile) ||
  /^lib\/db\/migrations\/(?:[a-zA-Z0-9_-]+\.sql|meta\/[a-zA-Z0-9_-]+\.json)$/u.test(
    file
  );

const fileSchema = z.strictObject({
  path: z.string().refine(safeNativePath, "Invalid native scaffold path"),
  content: z.string(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/u),
});
const recipeSchema = z.strictObject({
  version: z.literal(1),
  generator: z.literal(`chat-js@${packageJson.version}`),
  selection: installationSelectionSchema,
  appearance: z.array(z.string()),
  capabilities: z.array(resolvedItemSchema),
  native: z.array(fileSchema),
  eve: eveSourceSchema.optional(),
  board: z
    .array(
      fileSchema.extend({
        path: z.string().refine(safeBoardPath, "Invalid Board artifact path"),
      })
    )
    .optional(),
});
export type AgentRecipe = z.infer<typeof recipeSchema>;
const digest = (content: string): string =>
  createHash("sha256").update(content).digest("hex");

const validateWorkerRecipe = (recipe: AgentRecipe) => {
  if (
    recipe.selection.app?.kind === "none" &&
    (recipe.appearance.length ||
      recipe.capabilities.length ||
      recipe.native.some(
        ({ path: file }) => file !== "package.json" && file !== "bun.lock"
      ))
  ) {
    throw new Error(
      "Standalone agent recipes can only contain worker dependencies and native EVE sources."
    );
  }
  const installedItems = (recipe.selection.eve ?? []).filter(
    (id) =>
      recipe.selection.app?.kind !== "board" ||
      !factoryPreset.capabilities.some((item) => item.id === id)
  );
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
  if (recipe.selection.app?.kind === "board") {
    if (recipe.generator !== `chat-js@${packageJson.version}`) {
      throw new Error(
        `Replay this Board recipe with its recorded CLI version: ${recipe.generator}.`
      );
    }
    const paths = new Set(recipe.board?.map((file) => file.path));
    if (
      !boardWorkerFiles.every((workerFile) => paths.has(workerFile)) ||
      ![...paths].some((file) => file.endsWith(".sql"))
    ) {
      throw new Error(
        "Recipe is missing the Factory worker lock or Board migration."
      );
    }
  } else if (recipe.board !== undefined) {
    throw new Error("Only a Board recipe can contain Board artifacts.");
  }
  const seen = new Set<string>();
  for (const file of [...recipe.native, ...(recipe.board ?? [])]) {
    if (seen.has(file.path) || digest(file.content) !== file.sha256) {
      throw new Error(
        `Recipe source changed or duplicated: ${file.path}. Generate a new recipe explicitly.`
      );
    }
    seen.add(file.path);
  }
  const required =
    recipe.selection.app?.kind === "none"
      ? ["package.json", "bun.lock"]
      : ["components.json", "package.json", "bun.lock"];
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
  input: Pick<AgentRecipe, "selection" | "appearance" | "capabilities" | "eve">
): Promise<void> => {
  const files =
    input.selection.app?.kind === "none"
      ? ["package.json", "bun.lock"]
      : [
          ...new Set([
            ...nativePaths,
            ...(await optionalDirectoryFiles(cwd, "components/ui")),
          ]),
        ].toSorted();
  const native = await Promise.all(
    files.map(async (file) => {
      try {
        const content = await readFile(path.join(cwd, file), "utf-8");
        return { path: file, content, sha256: digest(content) };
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
  const board =
    input.selection.app?.kind === "board"
      ? await Promise.all(
          [
            ...boardWorkerFiles,
            ...(await optionalDirectoryFiles(cwd, "lib/db/migrations")),
          ]
            .toSorted()
            .map(async (file) => {
              const content = await readFile(path.join(cwd, file), "utf-8");
              return { path: file, content, sha256: digest(content) };
            })
        )
      : undefined;
  const recipe = parseAgentRecipe({
    version: 1,
    generator: `chat-js@${packageJson.version}`,
    ...input,
    native: native.filter((file) => file !== null),
    board,
  });
  await mkdir(path.join(cwd, "chatjs"), { recursive: true });
  await writeFile(
    path.join(cwd, recipePath),
    `${JSON.stringify(recipe, null, 2)}\n`
  );
};
