import { pluginFixture } from "../../../../packages/registry/test/plugin";

import { webApplicationIds } from "../../../../packages/registry/applications";
import assert from "node:assert/strict";
import { test } from "node:test";
import { previewCatalogItem } from "./preview-catalog";

import {
  previewApplication,
  previewFor,
  visibleScenes,
  pluginExamples,
  pluginPreviewLabel,
} from "./preview-capabilities";

const boardDeviceNotificationsItem = pluginFixture(
  "device-notifications-board"
);
const boardSearchItem = pluginFixture("search-board");
const searchItem = pluginFixture("search-chat");

void test("Create previews built-in app UI entries and excludes external lookalikes", () => {
  for (const item of [boardSearchItem, searchItem]) {
    const plugin = previewCatalogItem(item);
    assert.equal(pluginPreviewLabel(plugin), "Live preview");
    assert.equal(
      pluginPreviewLabel({ ...plugin, address: `@example/${plugin.name}` }),
      "Not previewed"
    );
  }
});

void test("Preview hints never grant external code access to Create", () => {
  const alerts = previewCatalogItem(boardDeviceNotificationsItem);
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
    ...previewCatalogItem({
      name: "reviewer",
      meta: {
        chatjs: {
          contractVersion: 4,
          id: "reviewer",
          kind: "plugin",
          requiresApp: "board",
        },
        boardPreview: "agent-reply",
      },
    }),
    address,
  };
  assert.deepEqual(pluginExamples("board", [plugin], [address]), [
    { source: address, example: "agent-reply" },
  ]);
  assert.deepEqual(
    pluginExamples("board", [{ ...plugin, boardPreview: "image" }], [address]),
    []
  );
  assert.equal(
    previewCatalogItem({
      name: "reviewer",
      meta: { boardPreview: "https://example.com/sample.js" },
    }).boardPreview,
    undefined
  );
});

void test("each local preview owns its scene names and has an unconditional first scene", () => {
  const seen = new Set<string>();
  assert.equal(previewFor("none"), undefined);
  for (const app of webApplicationIds) {
    const preview = previewFor(app);
    if (!preview) {
      continue;
    }
    assert.equal(preview.scenes[0].plugin, undefined);
    for (const scene of preview.scenes) {
      assert.ok(!seen.has(scene.name), scene.name);
      seen.add(scene.name);
      assert.equal(previewApplication(scene.name), app);
      if (scene.plugin !== undefined) {
        assert.equal(visibleScenes(preview, []).includes(scene), false);
        assert.equal(
          visibleScenes(preview, [scene.plugin]).includes(scene),
          true
        );
      }
    }
  }
});

void test("every built-in Board example points to a known local scene", async () => {
  const { pluginItems } =
    await import("../../../../packages/registry/src/plugins/catalog");
  for (const item of pluginItems) {
    if (item.meta.boardPreview !== undefined) {
      assert.equal(
        previewCatalogItem(item).boardPreview,
        item.meta.boardPreview,
        item.name
      );
    }
  }
});
