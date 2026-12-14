import { projectDirectory } from "#cli/helpers/project-options";
import { assertUiCompatibility } from "#cli/utils/ui-compatibility";
import { readInstalledPlugins } from "#cli/utils/installed-plugins";
import { Command } from "commander";
import { handleError } from "#cli/utils/handle-error";
import path from "node:path";
import { installedWebApp } from "#cli/utils/installed-app";
import { syncPlugins } from "#cli/utils/sync-plugins";
import { readInstalledTools, syncTools } from "#cli/utils/sync-tools";

export const sync = new Command("sync")
  .description("regenerate typed tool, plugin, and router registrations")
  .addOption(projectDirectory())
  .action(async (options: { readonly cwd: string }) => {
    try {
      const cwd = path.resolve(options.cwd);
      const app = await installedWebApp(cwd);
      if (app === undefined) {
        return;
      }
      await assertUiCompatibility(cwd, [
        ...(await readInstalledPlugins(cwd)),
        ...(await readInstalledTools(cwd)),
      ]);
      await syncTools(cwd);
      await syncPlugins(cwd, { app });
    } catch (error) {
      handleError(error);
    }
  });
