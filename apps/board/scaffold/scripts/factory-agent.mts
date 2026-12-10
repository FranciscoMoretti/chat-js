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

const configureFactoryAgent = async (input: string | undefined): Promise<void> => {
  const preset = presetSchema.parse(JSON.parse(await readFile(path.join(workerRoot, "agent-preset.json"), "utf-8")));
  const { dependencies } = z.object({ dependencies: z.object({ eve: z.string() }) }).parse(JSON.parse(await readFile(path.join(workerRoot, "package.json"), "utf-8")));
  if (dependencies.eve !== preset.runtime) throw new Error("The Factory preset targets Eve " + preset.runtime + ".");
  const bundled = new Set(preset.bundled.map((item) => item.id));
  const { agent, items } = z.object({
    agent: z.object({
      model: z.string().optional(),
      reasoning: z.string().default("provider-default"),
      defaultTools: z.boolean().default(true),
      disabledDefaultTools: z.array(z.string()).default([]),
      approval: z.literal("never", "Board runs unattended and cannot prompt for tool approval.").optional(),
      limits: z.object({ sessionTimeoutMs: z.union([z.number(),z.literal(false)]).optional() }).optional(),
      compaction: z.object({threshold: z.number().optional(), model: z.string().optional()}).optional(),
    }).prefault({}),
    items: z.array(z.string()).default([]),
  }).parse(JSON.parse(input ?? "{}"));
  for (const id of agent.disabledDefaultTools) {
    if (!preset.capabilities.some(item => item.default && item.id === id)) throw new Error(`${id} is not a selectable default tool in Board.`);
  }
  for (const id of items) {
    if (bundled.has(id) || Object.hasOwn(preset.unavailable, id)) throw new Error(`Factory already bundles or cannot use ${id}.`);
  }
  await mkdir(path.join(workerRoot, "agent/tools"), { recursive: true });
  await mkdir(path.join(workerRoot, "agent/extensions"), { recursive: true });
  const defaults = agent.defaultTools ? preset.capabilities.filter(item => item.default && !agent.disabledDefaultTools.includes(item.id)).map(item => item.id) : [];
  const selected = new Set([...defaults, ...items]);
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
      model: agent.model ?? (usesVercelGateway ? preset.model : gatewayModelDefaults.workflows.chat),
      reasoning: agent.reasoning,
      limits: agent.limits ?? {},
      compaction: agent.compaction ?? null,
      defaultTools: false,
    }, null, 2) + " as const;\n"
  );
  await writeFile(path.join(workerRoot, ".chatjs-native-items.json"), JSON.stringify([...selected]));
};

await configureFactoryAgent(process.argv[2]);
