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

// A native tool integration consumes an existing EVE selection. It can never
// supply the tool, choose its source, or grant a capability to the caller.
export const nativeToolIssues = (
  plugins: readonly {
    readonly id: string;
    readonly nativeTool?: { readonly name: string; readonly source: string };
  }[],
  tools: readonly {
    readonly id: string;
    readonly slot?: string;
    readonly tools: readonly {
      readonly toolExport: string;
      readonly rendererExport?: string;
      readonly composer?: unknown;
      readonly workflow?: boolean;
    }[];
  }[],
  sources: readonly string[],
  toolSources: Readonly<Record<string, string>>
) =>
  plugins.flatMap(({ id, nativeTool }) => {
    if (!nativeTool) {
      return [];
    }
    const { source, name } = nativeTool;
    const owner = tools.find((tool) =>
      tool.tools.some((entry) => (tool.slot ?? entry.toolExport) === name)
    );
    if (owner) {
      const entry = owner.tools.find((tool) => tool.toolExport === name);
      if (!Object.hasOwn(toolSources, owner.id)) {
        return [
          `${id} cannot verify the source of ${name}. Review your local changes and install ${source} with chat-js add before enabling this plugin.`,
        ];
      }
      if (
        source !== toolSources[owner.id] ||
        entry?.workflow !== true ||
        entry.rendererExport !== undefined ||
        entry.composer !== undefined ||
        sources.includes(source)
      ) {
        return [
          `${id} conflicts with the installed ${name} registration from ${owner.id}. Choose one tool implementation and one UI.`,
        ];
      }
      return [];
    }
    return sources.includes(source)
      ? []
      : [
          `${id} requires ${name} from ${source}. Select the native EVE item or remove this plugin.`,
        ];
  });
