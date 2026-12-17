import { z } from "zod";
import { pluginIdSchema } from "./metadata";
import type { RegistryItem } from "shadcn/schema";

// A selector is a public address, never an installed descriptor. Names refer
// to sibling items so selecting an integration cannot redirect to another registry.
const selectorSchema = z.strictObject({
  kind: z.literal("plugin"),
  id: pluginIdSchema,
  integrations: z.record(pluginIdSchema, pluginIdSchema),
});

export const pluginSelector = (metadata: unknown) =>
  metadata !== null &&
  typeof metadata === "object" &&
  "integrations" in metadata &&
  "kind" in metadata &&
  metadata.kind === "plugin"
    ? selectorSchema.parse(metadata)
    : undefined;

export const pluginSelectors = (
  items: readonly {
    name: string;
    meta: { chatjs: { id: string; requiresHost?: string } };
  }[]
): RegistryItem[] => {
  const groups = new Map<string, Map<string, string>>();
  for (const {
    name,
    meta: {
      chatjs: { id, requiresHost },
    },
  } of items) {
    if (name === id) {
      continue;
    }
    const group = groups.get(id) ?? new Map<string, string>();
    if (requiresHost === undefined || group.has(requiresHost)) {
      throw new Error(`Expected one integration per host for plugin ${id}.`);
    }
    group.set(requiresHost, name);
    groups.set(id, group);
  }
  return [...groups].map(([id, group]) => ({
    name: id,
    type: "registry:item",
    meta: {
      chatjs: selectorSchema.parse({
        kind: "plugin",
        id,
        integrations: Object.fromEntries(group),
      }),
    },
  }));
};
