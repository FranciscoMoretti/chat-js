import type { RegistryItem } from "shadcn/schema";
import { registryItemSchema } from "shadcn/schema";
import type { AuthoredItem, Item } from "../authoring";
import { assertItemDependencies } from "../dependency-contract";
import { descriptorTarget } from "../descriptor-target";
import {
  mapToolFiles,
  providerFiles,
  toolEntries,
  directories,
} from "../item-conventions";
import { boardPreviewSchema, toolDefinitionSchema } from "../metadata";
import { pluginItem } from "../plugin-item";
import {
  GATEWAY_CONTRACT_VERSION,
  gatewayDefinitionSchema,
} from "../src/gateways/definition";
import { sandboxDefinitionSchema } from "../sandbox-definition";
import registryPackage from "../package.json";
import { isCreateIcon } from "../create-icons";
import { compatibleGateway } from "./gateway";
import { checkEntries } from "./entries";

const toolMetadata = (
  options: Omit<Extract<AuthoredItem, { kind: "tool" }>, keyof Item>,
  id: string,
  files: string[]
) => {
  const { composer, tools, native, ...settings } = options;
  const inferred = toolEntries(id, files, composer);
  if (tools && composer) {
    throw new Error("Set composer on each entry when specifying tools.");
  }
  return toolDefinitionSchema.parse({
    ...inferred,
    ...settings,
    ...(native && {
      native: {
        ...native,
        files:
          native.layout === "tool"
            ? native.files
            : files
                .filter((file) => file.startsWith("agent/"))
                .map((file) => file.slice("agent/".length)),
      },
    }),
    tools: tools ?? inferred.tools,
    id,
    contractVersion: settings.uiBase ? 2 : 1,
  });
};

const pluginSourcePath = (file: string) =>
  file.startsWith("apps/") ? file : `src/${file}`;

const checkedIcon = (icon?: string) => {
  if (icon !== undefined && !isCreateIcon(icon)) {
    throw new Error(`Unknown Create icon: ${icon}`);
  }
  return icon;
};

const manifest = (
  item: AuthoredItem,
  sources: Map<string, string>
): RegistryItem => {
  const {
    id,
    title,
    icon: inputIcon,
    description,
    dependencies,
    registryDependencies,
    ...options
  } = item;
  if (id === undefined) {
    throw new Error("Resolve the item directory before compiling.");
  }
  const icon = checkedIcon(inputIcon);
  const presentation = icon === undefined ? {} : { icon };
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
      const { itemName, boardPreview, preview, ...definition } = options;
      const variants = files.some((file) => file.startsWith("apps/"));
      const app = variants ? definition.requiresApp : undefined;
      if (app === undefined && variants) {
        throw new Error(`Specify requiresApp for ${id} app variants.`);
      }
      const plugin = pluginItem(
        files.map(pluginSourcePath).toSorted(),
        {
          ...base,
          name: id,
          app,
          icon,
          preview,
          boardPreview: boardPreviewSchema.optional().parse(boardPreview),
        },
        definition
      );
      return { ...plugin, name: itemName ?? plugin.name };
    }
    case "tool": {
      const chatjs = toolMetadata(options, id, files);
      return {
        ...base,
        name: id,
        files: mapToolFiles(id, files),
        meta: { ...presentation, chatjs },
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
        meta: { ...presentation, chatjs },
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
        contractVersion: GATEWAY_CONTRACT_VERSION,
      });
      return {
        ...base,
        name: `${id}-gateway`,
        dependencies: generated?.dependencies ?? dependencies,
        files: providerFiles("gateway", id, [...sources.keys()]),
        meta: { ...presentation, chatjs },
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
  const prefix = `src/${directories[kind]}/${item.id}/`;
  const files = (result.files ?? []).map((file) => {
    const content = sources.get(
      file.path.slice(prefix.length).replace(/^src\//u, "")
    );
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
