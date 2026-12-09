import { spawnSync } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { gatewayModelDefaults } from "../chatjs/providers/gateway-defaults";
import { usesVercelGateway } from "../integrations/factory/lib/gateway";

import { workerRoot } from "../lib/eve/worker-root.ts";

const modelPattern = /^[^\s\p{Cc}]+$/u;
const capabilityId = z.string().max(2000).regex(/^(?:[a-z][a-z0-9_-]*\/[a-z][a-z0-9_-]*(?:\/[a-z0-9_-]+)*|@(?:chatjs|skills)\/[a-zA-Z0-9_-]+(?:\/(?!\.{1,2}(?:\/|$))[a-zA-Z0-9_.-]+)*)$/u);
const presetSchema = z.object({
  model: z.string().regex(modelPattern),
  runtime: z.string(),
  reasoning: z.array(z.string()),
  capabilities: z.array(z.object({
    id: z.string().regex(/^(?:tool\/[a-z_]+|extension\/agent-browser)$/u),
    default: z.boolean(),
    source: z.string(),
  })),
  bundled: z.array(z.object({ id: capabilityId })),
  unavailable: z.record(z.string(), z.string()),
});

const eve = (args: readonly string[]) => {
  const result = spawnSync(process.execPath, ["run", "eve", ...args], {
    cwd: workerRoot,
    stdio: "inherit",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`Eve command failed: eve ${args.join(" ")}`);
};

const installNative = async (items: readonly string[]) => {
  if (items.length === 0) return;
  if (items.some((id) => id.startsWith("@chatjs/"))) {
    const components = z.object({ registries: z.object({ "@chatjs": z.string() }) }).parse(JSON.parse(await readFile("components.json", "utf-8")));
    const registry = components.registries["@chatjs"].replace(/\/r\/(?:base\/|radix\/)?\{name\}\.json$/u, "/r/eve/{name}.json");
    if (registry === components.registries["@chatjs"]) throw new Error("Could not resolve the scaffold’s native ChatJS registry.");
    eve(["registry", "add", `@chatjs=${registry}`]);
  }
  for (const id of items) {
    eve(["add", id, "--skip-setup", "--non-interactive"]);
  }
  await writeFile(path.join(workerRoot, "eve-setup.md"), [
    "# Factory Eve integrations",
    "",
    "Review the installed integration files and the variables in this directory’s .env.example. For local development, set required variables in the generated app’s root .env.local.",
    "",
    "A Board-triggered run has a service identity. For a connection that defaults to per-user OAuth, configure app-scoped credentials where the provider supports them. Direct channels can use per-user credentials when they authenticate a user.",
    "",
    "Complete any provider setup from this directory:",
    "",
    ...items.map((id) => `- \`bun run eve add ${id} --skip-install\``),
    "",
  ].join("\n"));
};

export const configureFactoryAgent = async (
  input: string | undefined,
  addNative: (items: readonly string[]) => Promise<void> = installNative
): Promise<void> => {
  const preset = presetSchema.parse(JSON.parse(await readFile(path.join(workerRoot, "agent-preset.json"), "utf-8")));
  const { dependencies } = z.object({ dependencies: z.object({ eve: z.string() }) }).parse(JSON.parse(await readFile(path.join(workerRoot, "package.json"), "utf-8")));
  if (dependencies.eve !== preset.runtime) throw new Error("The Factory preset targets Eve " + preset.runtime + ".");
  const bundled = new Set(preset.bundled.map((item) => item.id));
  const config = input === undefined
    ? { model: undefined, reasoning: "provider-default", capabilities: preset.capabilities.filter((item) => item.default).map((item) => item.id) }
    : z.strictObject({
        model: z.string().trim().max(200).regex(modelPattern).optional(),
        reasoning: z.string().refine((value) => preset.reasoning.includes(value)),
        capabilities: z.array(capabilityId).refine((ids) =>
          ids.every((id) => !bundled.has(id) && !Object.hasOwn(preset.unavailable, id)),
          "Factory’s bundled or unavailable capabilities cannot be selected."
        ),
      }).parse(JSON.parse(input));
  await mkdir(path.join(workerRoot, "agent/tools"), { recursive: true });
  await mkdir(path.join(workerRoot, "agent/extensions"), { recursive: true });
  const selected = new Set(config.capabilities);
  await Promise.all(preset.capabilities.map(async (capability) => {
    const filename = capability.id.replace(/^tool\//u, "tools/").replace(/^extension\/agent-browser$/u, "extensions/browser");
    const destination = path.join(workerRoot, "agent", filename + ".ts");
    if (selected.delete(capability.id)) {
      await writeFile(destination, capability.source);
    } else {
      await rm(destination, { force: true });
    }
  }));
  await writeFile(
    path.join(workerRoot, "lib/agent-settings.ts"),
    "export const factoryAgent = " + JSON.stringify({
      model: config.model ?? (usesVercelGateway ? preset.model : gatewayModelDefaults.workflows.chat),
      reasoning: config.reasoning,
      defaultTools: false,
    }, null, 2) + " as const;\n"
  );
  await addNative([...selected]);
};

if (import.meta.main) {
  await configureFactoryAgent(process.argv[2], async (items) => {
    await writeFile(path.join(workerRoot, ".chatjs-native-items.json"), JSON.stringify(items));
  });
}
