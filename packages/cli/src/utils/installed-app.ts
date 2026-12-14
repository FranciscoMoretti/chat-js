import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import {
  appSelectionSchema,
  webApplicationIds,
} from "../../../registry/applications";

const recipeApp = z.object({
  selection: z.object({
    app: appSelectionSchema.optional(),
  }),
});
// During creation the recipe has not been written yet. Later sync/add/remove
// operations read the app selection recorded at installation.
export const installedApp = async (cwd: string) => {
  try {
    const source = await readFile(
      path.join(cwd, "chatjs/agent-recipe.json"),
      "utf-8"
    );
    const recipe: unknown = JSON.parse(source);
    return recipeApp.parse(recipe).selection.app ?? { kind: "chat" as const };
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return { kind: "chat" as const };
    }
    throw error;
  }
};

export const installedWebApp = async (cwd: string) => {
  const { kind: id } = await installedApp(cwd);
  return webApplicationIds.find((app) => app === id);
};
