import { publicRegistryUrlSchema } from "../../../packages/registry/registry-source";
import { applications } from "../../../packages/registry/applications";
import { normalizeStorageOptions } from "../../../packages/registry/storage-fields";
import type { StorageField } from "../../../packages/registry/storage-fields";
import {
  encodeAppPreset,
  readInstallationInput,
} from "../../../packages/registry/app-preset";
import { encodePreset } from "shadcn/preset";
import type { PresetConfig } from "shadcn/preset";
import sitePackage from "../package.json";
import type { UiBase } from "../../../packages/registry/ui-bases";
import {
  installationSelectionSchema,
  defaultAuthProviders,
} from "../../../packages/registry/installation";
import type { InstallationSelection } from "../../../packages/registry/installation";

import { defaultProviders } from "../../../packages/registry/create-catalog";

export const startingInstallation = installationSelectionSchema.parse({
  auth: defaultAuthProviders,
  plugins: [...applications.chat.plugins.defaults],
  ...defaultProviders({}),
});

const quoteArgument = (value: string): string =>
  /^[a-zA-Z0-9_./:@=-]+$/u.test(value)
    ? value
    : `'${value.replaceAll("'", "'\\''")}'`;

// The site can deploy before Release has verified the new CLI on npm.
// Promote together with the verified CLI pin. Never downgrade an imported
// restricted installation to an open one to make it exportable.
export const restrictedAccessAvailable =
  sitePackage.config.publishedCliSupportsRestrictedAccess;
export const restrictedAccessIssue =
  "This CLI release cannot create a restricted app. Turn off Restrict access to export an open app.";
export const accessExportIssue = (selection: InstallationSelection) =>
  !restrictedAccessAvailable && selection.restrictAccess === true
    ? restrictedAccessIssue
    : undefined;
const publishedCli = `chat-js@${sitePackage.config.publishedCliVersion}`;

export const commandPreset = (selection: InstallationSelection) => {
  const issue = accessExportIssue(selection);
  if (issue) {
    throw new Error(issue);
  }
  // Older CLIs reject unknown keys even when the value is false.
  const { restrictAccess, ...base } = selection;
  return encodeAppPreset(restrictAccess === true ? selection : base);
};

export const agentOnlyCommand = (selection: InstallationSelection): string =>
  [
    "bunx",
    publishedCli,
    "create",
    "my-agent",
    "--yes",
    "--app-preset",
    commandPreset(selection),
  ]
    .map(quoteArgument)
    .join(" ");

export const createCommand = (
  preset: Readonly<PresetConfig>,
  base: UiBase,
  installation: Readonly<InstallationSelection>,
  options?: Readonly<{ rtl: boolean; pointer: boolean }>
): string => {
  if (installation.app?.kind === "none") {
    return agentOnlyCommand(installation);
  }
  const code = commandPreset(installation);
  const args = [
    "bunx",
    publishedCli,
    "create",
    `my-${installation.app?.kind ?? "chat"}`,
    "--yes",
    "--app-preset",
    code,
    "--",
    "--preset",
    encodePreset(preset),
    "--base",
    base,
    ...(options
      ? [
          options.rtl ? "--rtl" : "--no-rtl",
          options.pointer ? "--pointer" : "--no-pointer",
        ]
      : []),
  ];
  return args.map(quoteArgument).join(" ");
};

/** One URL field carries the entire editable application configuration. */
export const encodeInstallationQuery = (selection: InstallationSelection) => ({
  app: encodeAppPreset(selection),
});

export type CreateProvider = Readonly<{
  id: string;
  title: string;
  fields?: readonly StorageField[];
}>;

export const readInstallationSelection = (
  query: URLSearchParams,
  gateways: readonly CreateProvider[],
  storageProviders: readonly CreateProvider[]
): InstallationSelection | null => {
  const encoded = query.get("app");
  if (encoded === null) {
    return startingInstallation;
  }
  try {
    const selection = readInstallationInput(encoded);
    const provider = storageProviders.find(
      (item) => item.id === selection.storage?.source
    );
    if (
      selection.gateway !== undefined &&
      !gateways.some((item) => item.id === selection.gateway) &&
      !publicRegistryUrlSchema.safeParse(selection.gateway).success
    ) {
      return null;
    }
    if (selection.storage) {
      if (!provider) {
        return null;
      }
      const fields = provider.fields ?? [];
      const options = normalizeStorageOptions(
        fields,
        selection.storage.options
      );
      if (
        Object.entries(options).some(([key, value]) => {
          const field = fields.find((candidate) => candidate.key === key);
          // An editable URL can contain an incomplete value. Final validation
          // reports field errors without making the entire draft inaccessible.
          return (
            !field ||
            (typeof value !== "string" &&
              !(field.type === "port" && typeof value === "number"))
          );
        })
      ) {
        return null;
      }
      selection.storage.options = options;
    }
    return selection;
  } catch {
    return null;
  }
};
