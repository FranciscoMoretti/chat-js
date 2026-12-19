import type { RegistryItem } from "shadcn/schema";
import { registryItemSchema } from "shadcn/schema";
import type { AuthoredItem } from "../../../registry/authoring";
import { assertItemDependencies } from "../../../registry/dependency-contract";
import { descriptorTarget } from "../../../registry/descriptor-target";
import {
  mapToolFiles,
  providerFiles,
  toolEntries,
  directories,
} from "../../../registry/item-conventions";
import {
  publicBoardPreviewSchema,
  toolDefinitionSchema,
} from "../../../registry/metadata";
import { pluginItem } from "../../../registry/plugin-item";
import { gatewayDefinitionSchema } from "../../../registry/src/gateways/definition";
import { sandboxDefinitionSchema } from "../../../registry/sandbox-definition";
import registryPackage from "../../../registry/package.json";
import { compatibleGateway } from "./gateway";
import { checkEntries } from "./entries";

const manifest = (
  item: AuthoredItem,
  sources: Map<string, string>
): RegistryItem => {
  const {
    id,
    title,
    description,
    dependencies,
    registryDependencies,
    ...options
  } = item;
  const base = {
    title,
    description,
    dependencies,
    registryDependencies,
    type: "registry:item" as const,
  };
  const files = [...sources.keys()];
  switch (options.kind) {
    case "plugin": {
      const { itemName, boardPreview, ...definition } = options;
      const plugin = pluginItem(
        files.map((file) => `src/${file}`),
        {
          ...base,
          name: id,
          boardPreview: publicBoardPreviewSchema.optional().parse(boardPreview),
        },
        definition
      );
      return { ...plugin, name: itemName ?? id };
    }
    case "tool": {
      const { composer, tools, ...settings } = options;
      const inferred = toolEntries(id, files, settings.config?.key, composer);
      if (tools && composer) {
        throw new Error("Set composer on each entry when specifying tools.");
      }
      const chatjs = toolDefinitionSchema.parse({
        ...inferred,
        ...settings,
        tools: tools ?? inferred.tools,
        id,
        contractVersion: settings.uiBase ? 2 : 1,
      });
      return {
        ...base,
        name: id,
        files: mapToolFiles(id, files),
        meta: { chatjs },
      };
    }
    case "sandbox": {
      const chatjs = sandboxDefinitionSchema.parse({
        id,
        kind: "sandbox",
        contractVersion: 1,
        envRequirements: options.envRequirements,
        capabilities: {
          persistent: options.persistent,
          runtimes: options.runtimes,
          cleanup: "eve-session",
          cancellation: "eve",
        },
      });
      return {
        ...base,
        name: `${id}-sandbox`,
        dependencies: [
          `eve@${registryPackage.devDependencies.eve}`,
          ...(dependencies ?? []),
        ],
        files: providerFiles("sandbox", id, files),
        meta: { chatjs },
      };
    }
    case "openai-compatible":
    case "gateway": {
      const generated =
        item.kind === "openai-compatible"
          ? compatibleGateway(item, sources.has("gateway/models.ts"))
          : undefined;
      if (generated) {
        if (sources.has("gateway.ts")) {
          throw new Error("Use defineGatewayItem for a custom gateway.ts.");
        }
        sources.set("gateway.ts", generated.source);
      }
      const chatjs = gatewayDefinitionSchema.parse({
        ...(generated?.definition ?? options),
        id,
        kind: "gateway",
        contractVersion: 1,
      });
      return {
        ...base,
        name: `${id}-gateway`,
        dependencies: generated?.dependencies ?? dependencies,
        files: providerFiles("gateway", id, [...sources.keys()]),
        meta: { chatjs },
      };
    }
    default: {
      throw new Error("Unsupported registry item.");
    }
  }
};

export const compileItem = (
  item: AuthoredItem,
  sources: Map<string, string>
) => {
  const result = manifest(item, sources);
  const kind = item.kind === "openai-compatible" ? "gateway" : item.kind;
  const prefix = `src/${directories[kind]}/${item.id}/${kind === "plugin" ? "src/" : ""}`;
  const files = (result.files ?? []).map((file) => {
    const content = sources.get(file.path.slice(prefix.length));
    if (content === undefined) {
      throw new Error(`Missing source ${file.path}`);
    }
    return { ...file, content };
  });
  if (files.length === 0) {
    throw new Error(`No source files for ${item.id}`);
  }
  assertItemDependencies(
    result,
    new Map(files.map((file) => [file.path, file.content]))
  );
  checkEntries(
    result,
    files,
    item.kind === "openai-compatible" && sources.has("gateway/models.ts")
  );
  const target = descriptorTarget(result);
  if (target !== undefined) {
    files.push({
      target,
      path: `descriptors/${result.name}.json`,
      type: "registry:file",
      content: `${JSON.stringify(result.meta?.chatjs, null, 2)}\n`,
    });
  }
  if (files.length !== new Set(files.map((file) => file.target)).size) {
    throw new Error(
      "Duplicate installation target. Descriptors are generated automatically."
    );
  }
  return registryItemSchema.parse({ ...result, files });
};
