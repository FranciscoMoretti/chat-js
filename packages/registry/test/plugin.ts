import { pluginItems } from "../src/plugins/catalog";

export const pluginFixture = (name: string) => {
  const item = pluginItems.find((entry) => entry.name === name);
  if (!item) {
    throw new Error(`Missing plugin fixture: ${name}`);
  }
  return item;
};
