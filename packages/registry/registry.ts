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
const names = new Set(["registry"]);
for (const { name } of [...registry.items, ...selectors]) {
  if (names.has(name)) {
    throw new Error(`Duplicate or reserved item name: ${name}`);
  }
  names.add(name);
}
export { toolItems } from "./src/tools/catalog";
export { registry };
