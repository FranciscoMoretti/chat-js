import { lstat, readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { electronPlugin } from "../../../registry/installation";
import { hasPluginEntry } from "../../../registry/plugin-entry";
import type { PluginDefinition } from "../../../registry/metadata";
import { readPluginDescriptors } from "./installed-plugins";
import {
  BETTER_AUTH_PACKAGES,
  parsePackageJson,
  toExactVersion,
} from "../helpers/package-manifest";
import { requireTemplateDir } from "../helpers/template-directory";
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

// Adding Desktop replaces the provider but preserves an existing companion.
// Mixed versions use different origin headers during the browser handoff.
export const checkDesktopAuth = async (
  cwd: string,
  items: readonly { readonly dependencies?: readonly string[] }[],
  electron?: "create" | "keep"
) => {
  const prefix = "@better-auth/electron@";
  const version = items
    .flatMap((item) => item.dependencies ?? [])
    .find((name) => name.startsWith(prefix))
    ?.slice(prefix.length);
  if (version === undefined || version === "") {
    return;
  }
  const checkManifest = async (directory: string, label: string) => {
    const manifest = parsePackageJson(
      await readFile(path.join(directory, "package.json"), "utf-8")
    );
    for (const name of BETTER_AUTH_PACKAGES) {
      for (const group of [
        manifest.dependencies,
        manifest.devDependencies,
        manifest.overrides,
      ]) {
        const pin = group?.[name];
        if (
          pin !== undefined &&
          (typeof pin !== "string" || toExactVersion(pin) !== version)
        ) {
          throw new Error(
            `Desktop requires ${name}@${version} in ${label}. Align Better Auth dependencies and overrides in the app and companion, reinstall both and rebuild Electron before retrying.`
          );
        }
      }
    }
  };
  await preflight(cwd, ["package.json"]);
  await checkManifest(cwd, "package.json");
  if (electron === "create") {
    await checkManifest(
      requireTemplateDir("electron"),
      "the CLI Electron template"
    );
  } else if (await electronInstalled(cwd)) {
    await checkManifest(path.join(cwd, "electron"), "electron/package.json");
  }
};
