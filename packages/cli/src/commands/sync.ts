import { lockInstallation } from "#cli/utils/installation-files";
import { warnMissingPluginMounts } from "#cli/utils/plugin-mounts";
import { projectDirectory } from "#cli/helpers/project-options";
import { assertUiCompatibility } from "#cli/utils/ui-compatibility";
import { readInstalledPlugins } from "#cli/utils/installed-plugins";
import { Command } from "commander";
import { handleError } from "#cli/utils/handle-error";
import path from "node:path";
import { installedWebApp } from "#cli/utils/installed-app";
import { planPluginRegistrations } from "#cli/utils/sync-plugins";
import { writeGeneratedFiles } from "#cli/utils/write-generated-files";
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
      await using _lock = await lockInstallation(cwd);
      const plugins = await readInstalledPlugins(cwd);
      await assertUiCompatibility(cwd, [
        ...plugins,
        ...(await readInstalledTools(cwd)),
      ]);
      const registrations = await planPluginRegistrations(cwd, plugins, {
        app,
      });
      await syncTools(cwd);
      await writeGeneratedFiles(cwd, registrations);
      warnMissingPluginMounts(cwd, plugins, { kind: app });
    } catch (error) {
      handleError(error);
    }
  });
