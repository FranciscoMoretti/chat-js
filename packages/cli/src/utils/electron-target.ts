import { lstat, readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { electronPlugin } from "../../../registry/installation";
import { hasPluginEntry } from "../../../registry/plugin-entry";
import type { PluginDefinition } from "../../../registry/metadata";
import { readPluginDescriptors } from "./installed-plugins";
import { preflight } from "./preflight";

const target = z.object({
  chatjs: z.object({ target: z.literal("electron") }),
});
const companion = target.extend({
  main: z.string().min(1),
  scripts: z.object({ dev: z.string().min(1) }),
});

// The creation recipe is a snapshot. The companion's own manifest says whether
// the project still has this target, including when it was added after create.
export const electronInstalled = async (cwd: string, requested = false) => {
  const directory = path.join(cwd, "electron");
  const entry = await lstat(directory).catch((error: unknown) => {
    if (!(
      error instanceof Error &&
      "code" in error &&
      error.code === "ENOENT"
    )) {
      throw error;
    }
    return null;
  });
  if (!entry) {
    return false;
  }
  let manifest: unknown;
  if (entry.isDirectory()) {
    await preflight(cwd, ["electron/package.json"]);
    try {
      manifest = JSON.parse(
        await readFile(path.join(directory, "package.json"), "utf-8")
      );
    } catch (error) {
      if (!(
        error instanceof SyntaxError ||
        (error instanceof Error && "code" in error && error.code === "ENOENT")
      )) {
        throw error;
      }
    }
  }
  if (!target.safeParse(manifest).success && !requested) {
    return false;
  }
  if (!companion.safeParse(manifest).success) {
    throw new Error(
      "Cannot use the existing electron/ path. Keep it safe by moving it aside or restore the companion's electron/package.json with chatjs.target set to electron, main and scripts.dev."
    );
  }
  return true;
};

const hasDesktopProvider = (plugin: PluginDefinition) =>
  hasPluginEntry(plugin, "auth/provider.ts");

export const planElectron = async (cwd: string) => {
  const keep = await electronInstalled(cwd, true);
  const plugins = await readPluginDescriptors(cwd);
  const existing = plugins.find((plugin) => plugin.id === electronPlugin);
  if (existing && !hasDesktopProvider(existing)) {
    throw new Error(
      "The installed plugin named desktop does not provide desktop authentication. Review its source and remove the conflicting plugin before adding Electron."
    );
  }
  return keep ? "keep" : "create";
};

export const checkElectronIntegration = async (
  cwd: string,
  plugins: readonly PluginDefinition[]
) => {
  if (!(await electronInstalled(cwd))) {
    return;
  }
  const integration = plugins.find((plugin) => plugin.id === electronPlugin);
  if (!integration || !hasDesktopProvider(integration)) {
    throw new Error(
      "The Electron companion requires the Desktop web integration. Run chat-js add --electron to restore it, or move electron/ outside this app before removing Desktop."
    );
  }
};
