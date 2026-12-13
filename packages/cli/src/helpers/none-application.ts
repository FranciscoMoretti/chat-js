import { resolveInfrastructure } from "../../../registry/infrastructure";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { writeAgentConfiguration } from "./agent-configuration";
import type { Assembly } from "./application-assembly";
import { scaffoldAgentProject } from "./project-channels";

export const assembly: Assembly<"none"> = {
  async scaffold({ cwd, selection, recipe }, name) {
    await scaffoldAgentProject(cwd, name);
    if (recipe) {
      await Promise.all(
        recipe.native.map(async (file) => {
          await writeFile(path.join(cwd, file.path), file.content);
        })
      );
    }
    await writeAgentConfiguration(
      cwd,
      selection.agent,
      undefined,
      resolveInfrastructure(selection).workflows === "postgres"
    );
  },
};
