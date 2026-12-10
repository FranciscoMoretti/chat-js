import { expect, test } from "bun:test";
import { createBoardSync } from "./sync";

const settings = {
  connectors: { github: "github/test", slack: "slack/test" },
  repositories: () => ({}),
  githubLogin: async () => await Promise.resolve(null),
  slackChannels: {},
  fixtureSlack: () => {
    throw new Error("Direct Slack must not start the Board fixture");
  },
} as const;

test("direct Slack leaves managed GitHub active and bypasses every Board Slack provider", () => {
  for (const mode of ["preview", "self-hosted", "managed"] as const) {
    const providers = createBoardSync({
      ...settings,
      slackDelivery: "eve",
      mode,
    });
    expect(Object.hasOwn(providers, "slack")).toBe(false);
    if (mode === "managed") {
      expect(Object.hasOwn(providers, "github")).toBe(true);
    }
  }
  const managed = createBoardSync({
    ...settings,
    mode: "managed",
    slackDelivery: "board",
  });
  expect(Object.keys(managed).toSorted()).toEqual(["github", "slack"]);
});
