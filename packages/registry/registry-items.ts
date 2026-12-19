import {
  modelSelectorUiItem,
  modelLogoItem,
  chatModelSelectorItem,
} from "./model-selector-ui";
import { sharedItems } from "./shared-items";
import { spreadsheetGridItem } from "./spreadsheet-grid";
import { builtInSandboxes } from "./src/sandboxes/catalog";
import type { RegistryItem } from "shadcn/schema";
import { builtInGateways } from "./src/gateways/catalog";
import { pluginItems } from "./src/plugins/catalog";
import { researchItem } from "./src/tools/research";
import { toolDefinitionSchema } from "./metadata";
import { attachWorkspaceFileItem } from "./attach-workspace-file";
import { searchCoreItem, searchUiItem } from "./src/ui/search/manifest";

import { singleTool, toolFiles } from "./src/tools/conventions";

const toolItems = (
  [
    {
      id: "generate-video",
      description: "Generate videos using the selected gateway and storage",
      dependencies: ["ai", "zod"],
      registryDependencies: [
        "@chatjs/media-generation",
        "@chatjs/video-player",
        "@chatjs/artifact-download",
      ],
      slot: "generateVideo",
      capability: "video",
    },
    {
      id: "generate-image",
      description:
        "Generate and edit images using the selected gateway and storage",
      dependencies: ["ai", "zod", "lucide-react"],
      registryDependencies: [
        "@chatjs/media-generation",
        "@chatjs/image-artifacts",
        "@chatjs/image-actions",
      ],
      slot: "generateImage",
      capability: "image",
    },
  ] as const
).map(
  ({
    id,
    dependencies,
    registryDependencies,
    description,
    slot,
    capability,
  }) => {
    const definition = singleTool(id, capability);
    return {
      name: id,
      type: "registry:item",
      dependencies: [...dependencies],
      registryDependencies: [...registryDependencies],
      description,
      files: toolFiles(id),
      meta: {
        chatjs: toolDefinitionSchema.parse({
          ...definition,
          id,
          slot,
          contractVersion: 1,
          kind: "tool",
          agentCategory: "tool",
          requiresChatJS: true,
          requiresGateway: [capability],
          requiresStorage: true,
        }),
      },
    } satisfies RegistryItem;
  }
);

const registryItems: RegistryItem[] = (
  [
    ...pluginItems,
    ...sharedItems,
    ...builtInGateways,
    ...builtInSandboxes,
    ...toolItems,
    attachWorkspaceFileItem,
    spreadsheetGridItem,
    modelLogoItem,
    modelSelectorUiItem,
    chatModelSelectorItem,
    searchCoreItem,
    searchUiItem,
    researchItem,
  ] satisfies RegistryItem[]
).map((item): RegistryItem => {
  const definition = toolDefinitionSchema.safeParse(item.meta?.chatjs);
  if (!definition.success) {
    return item;
  }
  return {
    ...item,
    meta: {
      ...item.meta,
      chatjs: {
        ...definition.data,
        channelSupport: definition.data.channelSupport ?? {
          web: "supported",
          slack: "unverified",
        },
      },
    },
  };
});
export { registryItems, toolItems };
