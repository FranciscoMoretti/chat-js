import assert from "node:assert/strict";
import { test } from "node:test";
import { installationCatalogItem } from "../../../../packages/registry/installation-catalog";
import {
  boardSearchItem,
  searchItem,
} from "../../../../packages/registry/src/plugins/search/manifest";
import { boardDeviceNotificationsItem } from "../../../../packages/registry/src/plugins/device-notifications/manifest";
import { boardExamples, pluginPreviewLabel } from "./preview-capabilities";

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

void test("Preview hints never grant external code access to Create", () => {
  const alerts = installationCatalogItem(boardDeviceNotificationsItem);
  assert.equal(pluginPreviewLabel(alerts), "Sample preview");
  assert.equal(
    pluginPreviewLabel({ ...alerts, preview: "sample" }),
    "Sample preview"
  );
  assert.equal(
    pluginPreviewLabel({
      ...alerts,
      address: "@example/alerts",
      preview: "sample",
    }),
    "Not previewed"
  );
});

void test("External Board plugins can request a local scene but cannot supply preview code or files", () => {
  const address = "@studio/reviewer";
  const plugin = {
    ...installationCatalogItem({
      name: "reviewer",
      meta: {
        chatjs: {
          contractVersion: 3,
          id: "reviewer",
          kind: "plugin",
          requiresHost: "board",
        },
        boardPreview: "agent-reply",
      },
    }),
    address,
  };
  assert.deepEqual(boardExamples([plugin], [address]), [
    { source: address, example: "agent-reply" },
  ]);
  assert.deepEqual(
    boardExamples([{ ...plugin, boardPreview: "image" }], [address]),
    []
  );
  assert.equal(
    installationCatalogItem({
      name: "reviewer",
      meta: { boardPreview: "https://example.com/sample.js" },
    }).boardPreview,
    undefined
  );
});
