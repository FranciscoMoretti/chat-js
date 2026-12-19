import path from "node:path";
import { Command } from "commander";
import { projectDirectory } from "#cli/helpers/project-options";
import {
  compositionMessages,
  inspectComposition,
  planSync,
} from "#cli/utils/composition";
import { handleError } from "#cli/utils/handle-error";
import { lockInstallation } from "#cli/utils/installation-files";
import { installedWebApp } from "#cli/utils/installed-app";
import { warnMissingPluginMounts } from "#cli/utils/plugin-mounts";
import { writeGeneratedFiles } from "#cli/utils/write-generated-files";

export const sync = new Command("sync")
  .description("regenerate typed tool, plugin, and router registrations")
  .addOption(projectDirectory())
  .option("--check", "verify installed registrations without writing", false)
  .action(
    async (options: { readonly cwd: string; readonly check: boolean }) => {
      try {
        const cwd = path.resolve(options.cwd);
        const app = await installedWebApp(cwd);
        if (app === undefined) {
          return;
        }
        if (options.check) {
          const { warnings, errors } = compositionMessages(
            await inspectComposition(cwd, app)
          );
          for (const warning of warnings) {
            process.stderr.write(`${warning}\n`);
          }
          if (errors.length) {
            throw new Error(errors.join("\n"));
          }
          process.stdout.write("Registrations are up to date.\n");
          return;
        }
        await using _lock = await lockInstallation(cwd);
        const { files, plugins } = await planSync(cwd, app);
        await writeGeneratedFiles(cwd, files);
        warnMissingPluginMounts(cwd, plugins, { kind: app });
      } catch (error) {
        handleError(error);
      }
    }
  );
