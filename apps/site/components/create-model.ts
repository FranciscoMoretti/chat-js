import { normalizeStorageOptions } from "../../../packages/registry/storage-fields";
import type { StorageField } from "../../../packages/registry/storage-fields";
import {
  encodeAppPreset,
  readInstallationInput,
} from "../../../packages/registry/app-preset";
import { DEFAULT_PRESET_CONFIG, encodePreset } from "shadcn/preset";
import type { PresetConfig } from "shadcn/preset";
import cliPackage from "../../../packages/cli/package.json";
import type { UiBase } from "../../../packages/registry/ui-bases";
import {
  installationSelectionSchema,
  defaultAuthProviders,
} from "../../../packages/registry/installation";
import type { InstallationSelection } from "../../../packages/registry/installation";

import {
  defaultFactoryBoardBackend,
  defaultFactoryGateway,
  factoryCliVersion,
  factoryDirectory,
  factoryInstallation,
  factorySetupArguments,
} from "./create-interfaces";

import { defaultFactoryAgent } from "./create-factory-agent";
import type { FactoryAgentDraft } from "./create-factory-agent";
import type { FactoryBoardBackend, FactoryOptions } from "./create-interfaces";

import { createCatalog } from "../../../packages/registry/create-catalog";
import { FONT_DEFINITIONS } from "../vendor/shadcn-create/lib/font-definitions";

export const startingInstallation = installationSelectionSchema.parse({
  auth: defaultAuthProviders,
  plugins: ["model-picker"],
  sandbox: createCatalog.sandboxProvider.defaultValue,
  gateway: createCatalog.gateway.defaultValue,
  storage: { source: createCatalog.storageProvider.defaultValue },
});

const quoteArgument = (value: string): string =>
  /^[a-zA-Z0-9_./:@=-]+$/u.test(value)
    ? value
    : `'${value.replaceAll("'", "'\\''")}'`;

export const createCommand = (
  preset: Readonly<PresetConfig>,
  base: UiBase,
  installation: Readonly<InstallationSelection>,
  options?: Readonly<{ cliVersion: string; directory: string }>
): string => {
  const code = encodeAppPreset(installation);
  const args = [
    "bunx",
    `chat-js@${options?.cliVersion ?? cliPackage.version}`,
    "create",
    options?.directory ?? "my-chat",
    "--yes",
    "--app-preset",
    code,
    "--",
    "--preset",
    encodePreset(preset),
    "--base",
    base,
  ];
  return args.map(quoteArgument).join(" ");
};

export const createFactoryCommand = ({
  origin,
  options,
  agent = defaultFactoryAgent,
  backend = defaultFactoryBoardBackend,
  gateway = defaultFactoryGateway,
  auth = defaultAuthProviders,
  storage,
  preset = DEFAULT_PRESET_CONFIG,
  base = "base",
  rtl = false,
  pointer = false,
}: Readonly<{
  origin: string;
  options: Readonly<FactoryOptions>;
  agent?: Readonly<FactoryAgentDraft>;
  backend?: FactoryBoardBackend;
  gateway?: string;
  auth?: NonNullable<InstallationSelection["auth"]>;
  storage?: InstallationSelection["storage"];
  preset?: Readonly<PresetConfig>;
  base?: UiBase;
  rtl?: boolean;
  pointer?: boolean;
}>): string => {
  const native = createCommand(
    preset,
    base,
    factoryInstallation(gateway, auth, storage, options["board-search"]),
    {
      cliVersion: factoryCliVersion,
      directory: factoryDirectory,
    }
  );
  const body = FONT_DEFINITIONS.find((font) => font.name === preset.font);
  const heading = FONT_DEFINITIONS.find(
    (font) => font.name === preset.fontHeading
  );
  return [
    `${native} ${rtl ? "--rtl" : "--no-rtl"} ${pointer ? "--pointer" : "--no-pointer"}`,
    ...factorySetupArguments({
      origin,
      options,
      agent,
      backend,
      fonts: { body: body?.dependency, heading: heading?.dependency },
    }).map((args) => args.map(quoteArgument).join(" ")),
  ].join(" && ");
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
      !gateways.some((item) => item.id === selection.gateway)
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
