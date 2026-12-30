import { expect, test } from "bun:test";
import { feedbackScope } from "./pr-feedback-scope";

test("the Site preview is checked with either of its app dependencies", () => {
  expect(
    feedbackScope(["apps/board/lib/board/client/labels.ts"], false)
  ).toEqual({
    broad: false,
    chat: false,
    projects: ["apps/board", "apps/site"],
  });
  expect(feedbackScope(["apps/chat/lib/eve/message-input.ts"], false)).toEqual({
    broad: false,
    chat: true,
    projects: ["apps/chat", "apps/site"],
  });
});

test.each([
  "packages/registry/src/gateways/openai/src/gateway.ts",
  "bun.lock",
  ".github/workflows/unit.yml",
  "apps/chat/tsconfig.json",
  "apps/chat/lib/db/schema.ts",
  "apps/chat/lib/db/migrations/0001.sql",
  "apps/chat/scripts/repair-search-preview.sql",
  "apps/chat/chatjs/plugins/mcp/validate-env.ts",
  "apps/chat/lib/é.test.ts",
])("includes full Chat coverage for %s", (file) => {
  expect(feedbackScope([file], false)).toMatchObject({
    broad: true,
    chat: true,
  });
});

test("an empty diff or a missing import edge keeps the full selection", () => {
  expect(feedbackScope([], false).broad).toBe(true);
  expect(feedbackScope(["apps/chat/lib/removed.ts"], true).broad).toBe(true);
});
