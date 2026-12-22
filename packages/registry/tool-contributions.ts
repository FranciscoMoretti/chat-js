import type { ToolDefinition } from "./metadata";

type Contribution = Pick<ToolDefinition, "id" | "slot"> & {
  readonly tools: readonly { readonly toolExport: string }[];
  readonly requiresTools: readonly string[];
};

// Provider slots rename the exported function in every generated registration.
export const toolRegistrationKey = (
  item: Pick<Contribution, "slot">,
  tool: { readonly toolExport: string }
) => item.slot ?? tool.toolExport;

export const toolContributionIssues = (
  definitions: readonly Contribution[]
) => {
  const issues: string[] = [];
  const owners = new Map<string, Contribution>();
  for (const definition of definitions) {
    for (const tool of definition.tools) {
      const key = toolRegistrationKey(definition, tool);
      const previous = owners.get(key);
      if (previous) {
        issues.push(
          previous.slot !== undefined && previous.slot === definition.slot
            ? `Only one ${key} tool can be selected. Choose between ${previous.id} and ${definition.id}.`
            : `Duplicate installed tool registration key: ${key} (${previous.id}, ${definition.id}).`
        );
      }
      owners.set(key, definition);
    }
  }
  for (const definition of definitions) {
    const missing = definition.requiresTools.filter((key) => !owners.has(key));
    if (missing.length) {
      issues.push(
        `${definition.id} requires installed tools: ${missing.join(", ")}`
      );
    }
  }
  return issues;
};
