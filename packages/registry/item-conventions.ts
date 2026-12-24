import type { PluginDefinition, ToolDefinition } from "./metadata";
import type { RegistryItem } from "shadcn/schema";
import type { GatewayDefinition } from "./src/gateways/definition";
import type { CreateIcon } from "./create-icons";
import type { sandboxDefinitionSchema } from "./sandbox-definition";
import type { z } from "zod";

export const directories = {
  gateway: "gateways",
  tool: "tools",
  sandbox: "sandboxes",
  plugin: "plugins",
} as const;

export const mapToolFiles = (id: string, files: readonly string[]) =>
  files.map((file) => ({
    path: `src/tools/${id}/src/${file}`,
    target: file.startsWith("agent/")
      ? `~/${file}`
      : `~/chatjs/tools/${id}/${file}`,
    type: "registry:file" as const,
  }));

export const toolNames = (id: string) => {
  const stem = id
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join("");
  const key = stem.charAt(0).toLowerCase() + stem.slice(1);
  return {
    key,
    toolExport: `${key}Tool`,
    rendererExport: `${stem}Renderer`,
    availabilityExport: `${key}Availability`,
  };
};

// A bundle with several tools must map each named export explicitly.
export const toolEntries = (
  id: string,
  files: readonly string[],
  configKey?: string,
  composer?: ToolDefinition["tools"][number]["composer"]
) => {
  const names = toolNames(id);
  if (!files.includes("tool.ts")) {
    throw new Error(`Missing tool.ts for ${id}`);
  }
  if (configKey !== undefined && !files.includes("configuration-schema.ts")) {
    throw new Error(`Missing configuration-schema.ts for ${id}`);
  }
  return {
    ...(files.includes("configuration-schema.ts") && {
      config: { key: configKey ?? names.key },
    }),
    ...(files.includes("availability.ts") && {
      availabilityExport: names.availabilityExport,
    }),
    tools: [
      {
        composer,
        toolExport: names.toolExport,
        ...(files.includes("renderer.tsx") && {
          rendererExport: names.rendererExport,
        }),
      },
    ],
  };
};

export const providerFiles = (
  kind: "sandbox" | "gateway",
  id: string,
  files: readonly string[]
) => {
  const entry = kind === "gateway" ? "chatjs/providers" : "agent";
  if (
    files.some((file) => file !== `${kind}.ts` && !file.startsWith(`${kind}/`))
  ) {
    throw new Error(
      `Put supporting files in src/${kind}/ beside src/${kind}.ts`
    );
  }
  return files.map((file) => ({
    path: `src/${directories[kind]}/${id}/src/${file}`,
    target: `~/${entry}/${file}`,
    type: "registry:file" as const,
  }));
};

interface Definitions {
  gateway: GatewayDefinition;
  sandbox: z.infer<typeof sandboxDefinitionSchema>;
  plugin: PluginDefinition;
  tool: ToolDefinition;
}
export type CatalogItem<K extends keyof Definitions> = Omit<
  RegistryItem,
  "files" | "meta"
> & {
  type: "registry:item";
  files: { path: string; target: string; type: "registry:file" }[];
  title: string;
  meta: {
    icon?: CreateIcon;
    preview?: "sample" | "installed" | "guest";
    boardPreview?: string;
    chatjs: Definitions[K];
  };
};
