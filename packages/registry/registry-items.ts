import { sharedItems } from "./shared-items";
import { builtInSandboxes } from "./src/sandboxes/catalog";
import type { RegistryItem } from "shadcn/schema";
import { builtInGateways } from "./src/gateways/catalog";
import { pluginItems } from "./src/plugins/catalog";
import { toolItems } from "./src/tools/catalog";

export const registryItems: RegistryItem[] = [
  ...pluginItems,
  ...sharedItems,
  ...builtInGateways,
  ...builtInSandboxes,
  ...toolItems,
];
