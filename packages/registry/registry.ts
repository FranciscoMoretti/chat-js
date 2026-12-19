import { registrySchema } from "shadcn/schema";
import { registryItems } from "./registry-items";
import { builtInStorage } from "./src/storage/catalog";
import { versionedRegistryItem } from "./dependency-contract";

import { pluginSelectors } from "./plugin-integrations";
import { pluginItems } from "./src/plugins/catalog";

export const selectors = pluginSelectors(pluginItems);
const registry = registrySchema.parse({
  homepage: "https://chatjs.dev",
  name: "chatjs",
  items: [...registryItems, ...builtInStorage].map(versionedRegistryItem),
});
export { toolItems } from "./registry-items";
export { registry };
