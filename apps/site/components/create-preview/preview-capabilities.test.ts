import { hasPluginEntry } from "../../../../packages/registry/plugin-entry";
import assert from "node:assert/strict";
import { test } from "node:test";
import { pluginItems } from "../../../../packages/registry/src/plugins/catalog";
import { pluginDefinitionSchema } from "../../../../packages/registry/metadata";
import { livePreviewPlugins } from "./preview-capabilities";

void test("every built-in signed-in chat UI plugin is registered in Create", () => {
  const visible = pluginItems.flatMap((item) => {
    const definition = pluginDefinitionSchema.parse(item.meta?.chatjs);
    return hasPluginEntry(definition, "chat-ui.ts") ||
      hasPluginEntry(definition, "artifact-ui.ts")
      ? [definition.id]
      : [];
  });
  assert.deepEqual(livePreviewPlugins.toSorted(), visible.toSorted());
});
