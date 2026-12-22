import { expect, test } from "bun:test";

import { installationSelectionSchema, targetPlugins } from "../installation";

// JSON/preset is a public boundary: runtime presence flags must not be accepted.
test("selection accepts addresses and rejects unknown presence/config fields", () => {
  expect(installationSelectionSchema.parse({})).toEqual({
    plugins: [],
    tools: [],
  });
  expect(
    installationSelectionSchema.parse({
      plugins: ["@chatjs/mcp"],
      gateway: "https://example.com/gateway.json",
      storage: { source: "memory" },
      tools: ["deep-research"],
    })
  ).toEqual({
    plugins: ["@chatjs/mcp"],
    gateway: "https://example.com/gateway.json",
    storage: { options: {}, source: "memory" },
    tools: ["deep-research"],
  });
  expect(() => installationSelectionSchema.parse({ mcp: true })).toThrow();
  expect(() =>
    installationSelectionSchema.parse({ storage: { source: "" } })
  ).toThrow();
  expect(() => installationSelectionSchema.parse({ plugins: [""] })).toThrow();
  expect(() => installationSelectionSchema.parse({ gateway: "" })).toThrow();
  expect(() => installationSelectionSchema.parse({ tools: [""] })).toThrow();
  expect(() =>
    installationSelectionSchema.parse({
      storage: { enabled: true, source: "memory" },
    })
  ).toThrow();
});

test("only Board sync contributes Slack delivery, once per selection", () => {
  const board = installationSelectionSchema.parse({
    app: { kind: "board" },
    eve: ["channel/slack"],
  });
  expect(targetPlugins(board)).toEqual([]);
  const mirror = { ...board, eve: ["integration/board-slack"] };
  expect(targetPlugins(mirror)).toEqual(["slack-delivery"]);
  expect(
    targetPlugins({ ...mirror, plugins: ["@chatjs/slack-delivery"] })
  ).toEqual([]);
});
