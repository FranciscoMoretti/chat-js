import type { z } from "zod";
import type {
  PluginDefinition,
  boardPreviewSchema,
  toolDefinitionSchema,
} from "./metadata.js";
import type { sandboxDefinitionSchema } from "./sandbox-definition.js";
import type { GatewayDefinition } from "./src/gateways/definition.js";

export interface Item {
  id: string;
  icon?: string;
  title: string;
  description?: string;
  dependencies?: string[];
  registryDependencies?: string[];
}

type Options<T> = Item & Omit<T, "kind" | "contractVersion" | "id">;
type Tool = z.input<typeof toolDefinitionSchema>;
type Sandbox = z.input<typeof sandboxDefinitionSchema>;

export const defineToolItem = (
  options: Options<Omit<Tool, "tools" | "native">> & {
    /** Publish an EVE-only sibling from src/agent/ or a standalone tool and helpers. */
    native?:
      | { layout: "agent"; dependencies: string[] }
      | { layout: "tool"; files: string[]; dependencies: string[] };
    composer?: Tool["tools"][number]["composer"];
    tools?: Tool["tools"];
  }
) => ({ ...options, kind: "tool" as const });

interface PluginItemOptions extends Omit<
  Options<Omit<PluginDefinition, "files">>,
  "id"
> {
  /** Defaults to the plugin directory name. */
  id?: string;
  /** Registry folder and output name when publishing a separate implementation. */
  itemName?: string;
  preview?: "sample" | "installed" | "guest";
  /** A built-in Create example. No external plugin code runs in the preview. */
  boardPreview?: z.input<typeof boardPreviewSchema>;
  /** One entry per apps/<app> folder. Dependencies are additive. */
  apps?: Record<
    string,
    Partial<Omit<PluginItemOptions, "apps" | "id" | "itemName" | "requiresApp">>
  >;
}

export const definePluginItem = (options: PluginItemOptions) => ({
  ...options,
  kind: "plugin" as const,
});

export const defineSandboxItem = (
  options: Options<Omit<Sandbox, "capabilities">> & {
    persistent?: boolean;
    runtimes: Sandbox["capabilities"]["runtimes"];
  }
) => ({ ...options, kind: "sandbox" as const });

export const defineGatewayItem = (
  options: Options<Omit<GatewayDefinition, "optionalEnv">> & {
    optionalEnv?: string[];
  }
) => ({ ...options, kind: "gateway" as const });

/** Generate a language-only adapter. Optional gateway/models.ts can filter or enrich each catalog entry. */
export const defineOpenAICompatibleGateway = (
  options: Item & {
    baseURL: string;
    apiKeyEnv: string;
    defaultModel: string;
  }
) => ({ ...options, kind: "openai-compatible" as const });

export type AuthoredItem = ReturnType<
  | typeof defineToolItem
  | typeof definePluginItem
  | typeof defineSandboxItem
  | typeof defineGatewayItem
  | typeof defineOpenAICompatibleGateway
>;
