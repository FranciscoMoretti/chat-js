import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { z } from "zod";
import { readProviderLiteral } from "./provider-config";
import { projectIdentity } from "./installed-app";
import { optionalFile } from "./installation-files";
import { preflight } from "./preflight";

const notFound = -1;
const startOfFile = 0;

const managedSections =
  /^# <chatjs-(?<section>gateway-provider|storage-provider|sandbox-provider|installed-capabilities)>\r?\n[\s\S]*?^# <\/chatjs-\k<section>>\r?$/gmu;

// Keep shared requirements in each owning section so replacing a provider
// promotes the next reference without losing a still-required credential.
const uniqueAssignments = (source: string) => {
  const seen = new Set<string>();
  return source.replaceAll(managedSections, (block) =>
    block.replaceAll(
      /^(?:# Shared: )?(?<name>[A-Z_][A-Z0-9_]*)=$/gmu,
      (_, name: string) => {
        if (seen.has(name)) {
          return `# Shared: ${name}=`;
        }
        seen.add(name);
        return `${name}=`;
      }
    )
  );
};

const replaceEnvironmentSection = (
  original: string,
  section:
    | "gateway-provider"
    | "storage-provider"
    | "sandbox-provider"
    | "installed-capabilities",
  variables: readonly string[]
): string => {
  const start = `# <chatjs-${section}>`;
  const end = `# </chatjs-${section}>`;
  const from = original.indexOf(start);
  const to = original.indexOf(end);
  const preserved = original.replaceAll(managedSections, "");
  const entries = [...new Set(variables)]
    .toSorted()
    .filter((name) => !new RegExp(`^${name}=`, "mu").test(preserved))
    .map((name) => `${name}=`);
  const block =
    entries.length === 0
      ? ""
      : `${start}\n# Credentials for installed source. Fill applicable alternatives in .env.local.\n${entries.join("\n")}\n${end}`;
  if (from !== notFound && to >= from) {
    const before = original.slice(startOfFile, from);
    const after = original.slice(to + end.length);
    return uniqueAssignments(
      block
        ? before + block + after
        : before + after.replace(/^(?:\r?\n){1,2}/u, "")
    );
  }
  return block ? uniqueAssignments(`${original}\n${block}\n`) : original;
};

export const updateEnvironmentExample = async (
  cwd: string,
  section:
    | "gateway-provider"
    | "storage-provider"
    | "sandbox-provider"
    | "installed-capabilities",
  variables: readonly string[]
): Promise<void> => {
  await preflight(cwd, [".env.example"]);
  const file = path.join(cwd, ".env.example");
  const original = await readFile(file, "utf-8").catch((error: unknown) => {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return "";
    }
    throw error;
  });
  await writeFile(
    file,
    replaceEnvironmentSection(original, section, variables)
  );
};

interface Consumer {
  readonly envRequirements?: readonly {
    readonly options: readonly (readonly string[])[];
  }[];
}

export const environmentVariables = (consumers: readonly Consumer[]) =>
  consumers.flatMap(
    (item) =>
      item.envRequirements?.flatMap((requirement) =>
        requirement.options.flat()
      ) ?? []
  );

// Plan the sample alongside registrations so removal and sync use exactly
// the same consumers as installation. Never import provider code or read .env.local.
export const planEnvironment = async (
  cwd: string,
  plugins: readonly (Consumer & { readonly requiresGateway?: boolean })[],
  tools: readonly Consumer[]
) => {
  const file = ".env.example";
  await preflight(cwd, [file]);
  const current = await optionalFile(path.join(cwd, file));
  if (!current) {
    return null;
  }
  const original = current.toString("utf-8");
  const project = await projectIdentity(cwd);
  const app = project?.app;
  const connected = app?.kind !== "none" && app?.connectAgent === true;
  const consumers = connected ? plugins : [...plugins, ...tools];
  const variables = environmentVariables(consumers);
  let next = replaceEnvironmentSection(
    original,
    "installed-capabilities",
    variables
  );
  if (connected) {
    if (plugins.some((plugin) => plugin.requiresGateway === true)) {
      const source = "chatjs/providers/gateway-defaults.ts";
      await preflight(cwd, [source]);
      const keys = z
        .array(z.string())
        .parse(await readProviderLiteral(cwd, source, "gatewayEnvVariables"));
      next = replaceEnvironmentSection(next, "gateway-provider", keys);
    } else {
      next = next.replace(
        /^# <chatjs-gateway-provider>[^]*?^# <\/chatjs-gateway-provider>\n?/mu,
        ""
      );
    }
  }
  next = uniqueAssignments(next);
  return next === original ? null : next;
};
