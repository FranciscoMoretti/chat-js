import { registry } from "../../../registry/registry";
import {
  installationCatalog,
  resolveInstallationSelection,
} from "../../../registry/installation-catalog";
import { publicRegistryUrlSchema } from "../../../registry/registry-source";
import { readInstallationInput } from "../../../registry/app-preset";
import type { CreateSelectionFlags } from "./selection-options";

interface CreateInstallationInput {
  readonly appPreset?: string;
  readonly installation?: string;
  readonly storageConfig?: CreateSelectionFlags["storageConfig"];
}

export const assertExclusiveInstallation = (
  options: Readonly<Record<string, unknown>>
): void => {
  if (options.installation === undefined && options.appPreset === undefined) {
    return;
  }
  if (options.installation !== undefined && options.appPreset !== undefined) {
    throw new Error("--app-preset and --installation cannot be combined.");
  }
  const conflicts = Object.keys(options).filter(
    (key) =>
      !["appPreset", "installation", "storageConfig", "target", "yes"].includes(
        key
      ) && options[key] !== undefined
  );
  if (conflicts.length) {
    throw new Error(
      `--app-preset/--installation cannot be combined with other installation options: ${conflicts.join(", ")}. Native shadcn options still go after --.`
    );
  }
};

const isExternalItem = (address: string) =>
  publicRegistryUrlSchema.safeParse(address).success;

/** Create's complete catalog selection bypasses the interactive feature defaults. */
export const readCreateInstallation = (input: CreateInstallationInput) => {
  assertExclusiveInstallation({ ...input });
  const { appPreset, installation, storageConfig } = input;
  if (storageConfig !== undefined) {
    throw new Error(
      "Include storage options in the application configuration, not --storage-config."
    );
  }
  if (appPreset !== undefined && appPreset.trim().startsWith("{")) {
    throw new Error(
      "--app-preset expects a compact code; use --installation for JSON."
    );
  }
  if (installation !== undefined && !installation.trim().startsWith("{")) {
    throw new Error(
      "--installation expects JSON; use --app-preset for compact codes."
    );
  }
  const requested = readInstallationInput(appPreset ?? installation ?? "");
  if (requested.app?.kind === "board" && requested.agent !== undefined) {
    throw new Error(
      "Use app.agent to configure the Factory worker in a Board preset."
    );
  }
  const resolution = resolveInstallationSelection(
    {
      ...requested,
      plugins: requested.plugins.filter(
        (address): boolean => !isExternalItem(address)
      ),
      tools: requested.tools.filter(
        (address): boolean => !isExternalItem(address)
      ),
    },
    installationCatalog(registry.items)
  );
  if (resolution.issues.length) {
    throw new Error(resolution.issues.join("\n"));
  }
  if (resolution.selection.gateway === undefined) {
    throw new Error("The app selection requires a model gateway.");
  }
  // The installation planner fetches and validates these using shadcn, just
  // as it does for explicit --tool and --plugin selections.
  return {
    ...resolution.selection,
    plugins: [
      ...resolution.selection.plugins,
      ...requested.plugins.filter(isExternalItem),
    ],
    tools: [
      ...resolution.selection.tools,
      ...requested.tools.filter(isExternalItem),
    ],
  };
};
