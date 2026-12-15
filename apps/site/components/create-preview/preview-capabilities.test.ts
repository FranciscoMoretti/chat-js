import assert from "node:assert/strict";
import { test } from "node:test";
import { installationCatalogItem } from "../../../../packages/registry/installation-catalog";
import { boardSearchItem } from "../../../../packages/registry/src/plugins/board-search/manifest";
import { searchItem } from "../../../../packages/registry/src/plugins/search/manifest";
import { pluginPreviewLabel } from "./preview-capabilities";

void test("Create previews built-in app UI entries and excludes external lookalikes", () => {
  for (const item of [boardSearchItem, searchItem]) {
    const plugin = installationCatalogItem(item);
    assert.equal(pluginPreviewLabel(plugin), "Live preview");
    assert.equal(
      pluginPreviewLabel({ ...plugin, address: `@example/${plugin.name}` }),
      "Not previewed"
    );
  }
});
