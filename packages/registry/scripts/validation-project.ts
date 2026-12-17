import { AUTHENTICATION_DEFAULTS } from "../../web/next/lib/web-config";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pluginPrimitives } from "../../cli/src/helpers/native-scaffold";
import registryPackage from "../package.json";
import { scaffoldFromTemplate } from "../../cli/src/helpers/scaffold";
import { prepareScaffoldUi } from "../../cli/src/helpers/scaffold-ui";
import { renderAgentConfiguration } from "../../cli/src/helpers/agent-configuration";
import { buildConfigTs } from "../../cli/src/helpers/config-builder";
import { parsePackageJson } from "../../cli/src/helpers/package-manifest";
import { readProjectFiles } from "@chat-js/registry-validation";
import { gatewayDefinitionSchema } from "../src/gateways/definition";
import type { InstallationSelection } from "../installation";
import { generateInstallation } from "./installation-generator";

// Explicit fixture roots support both hoisted and isolated workspace installs.
// The virtual consumer manifest still controls which dependencies are visible.
export const validationDependencyFixtures = [
  path.resolve(import.meta.dir, "../../../apps/chat"),
  path.resolve(import.meta.dir, ".."),
];

interface ValidationCore {
  readonly files: ReadonlyMap<string, Uint8Array>;
  readonly primitives: "reference" | "installed";
}

/** Prepare the real CLI core once, independently of the combination matrix. */
export const prepareValidationCore = async (): Promise<ValidationCore> => {
  const temporary = await mkdtemp(
    path.join(tmpdir(), "chatjs-validation-core-")
  );
  try {
    await scaffoldFromTemplate(temporary);
    await prepareScaffoldUi(temporary);
    return {
      files: await readProjectFiles(temporary),
      primitives: "reference",
    };
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
};

const defaultIdentity = { name: "validation-app", title: "Validation App" };

/** No validation-specific plugin file or registration inventory. */
export const renderValidationProject = async (
  core: ValidationCore,
  selection: InstallationSelection,
  identity = defaultIdentity
) => {
  const installation = await generateInstallation(selection, {
    projectFiles: core.files,
  });
  const files = new Map(core.files);
  const put = (file: string, source: string): void => {
    files.set(file, new TextEncoder().encode(source));
  };
  for (const [file, content] of installation.files) {
    put(file, content);
  }
  const gateway = gatewayDefinitionSchema.parse(
    installation.items.find(
      (item) => gatewayDefinitionSchema.safeParse(item.meta?.chatjs).success
    )?.meta?.chatjs
  );
  const config = buildConfigTs({
    product: "chat",
    appName: identity.title,
    appPrefix: identity.name,
    appUrl: "http://localhost:3000",
    gateway: gateway.id,
    gatewayDefaults: gateway.defaults,
    auth: AUTHENTICATION_DEFAULTS,
  });
  put(
    "app.config.ts",
    `${config.app}\nexport const application = { dependencies: ["database"] as const };\n`
  );
  put(
    "agent.config.ts",
    renderAgentConfiguration(selection.agent, config.agent).source
  );
  const manifest = parsePackageJson(
    new TextDecoder().decode(files.get("package.json"))
  );
  const dependencies = { ...manifest.dependencies };
  // The offline matrix starts from the complete Base UI reference set.
  // Packed parity already ran shadcn and must keep its exact files and versions.
  if (core.primitives === "reference") {
    const selected = new Set(
      installation.items.flatMap((item) => item.registryDependencies ?? [])
    );
    for (const name of pluginPrimitives) {
      if (!selected.has(name)) {
        files.delete(`components/ui/${name}.tsx`);
      }
    }
    if (selected.has("command")) {
      dependencies.cmdk = registryPackage.devDependencies.cmdk;
    }
  }
  const devDependencies = { ...manifest.devDependencies };
  const declared = new Map<string, string>();
  for (const item of installation.items) {
    for (const [specs, target] of [
      [item.dependencies ?? [], dependencies],
      [item.devDependencies ?? [], devDependencies],
    ] as const) {
      for (const spec of specs) {
        const separator = spec.indexOf("@", 1);
        const name = separator === -1 ? spec : spec.slice(0, separator);
        const version =
          separator === -1
            ? (dependencies[name] ?? devDependencies[name])
            : spec.slice(separator + 1);
        if (!version) {
          throw new Error(
            `Cannot validate unversioned new dependency: ${spec}`
          );
        }
        const previous = declared.get(name);
        if (previous !== undefined && previous !== version) {
          throw new Error(
            `Conflicting dependency declarations for ${name}: ${previous}, ${version}`
          );
        }
        declared.set(name, version);
        target[name] = version;
      }
    }
  }
  put(
    "package.json",
    JSON.stringify(
      { ...manifest, name: identity.name, dependencies, devDependencies },
      null,
      2
    )
  );
  return { ...installation, files };
};
