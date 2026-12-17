import { expect, test } from "bun:test";
import { createGitHubSync } from "./direct-github";
import { createSlackSync } from "./sync";

test("direct Slack bypasses Board mirroring on every host", () => {
  for (const mode of ["preview", "self-hosted", "managed"] as const) {
    expect(
      createSlackSync({
        mode,
        connector: "slack/test",
        slackChannels: {},
        fixtureSlack: () => {
          throw new Error("Direct Slack must not start the Board fixture");
        },
        slackDelivery: "eve",
      })
    ).toEqual({});
  }
});

test("GitHub and Slack sync work independently and compose on managed Board", () => {
  const github = {
    connector: "github/test",
    repositories: () => ({}),
    githubLogin: async () => await Promise.resolve(null),
  };
  expect(createGitHubSync({ ...github, mode: "preview" })).toEqual({});
  const managed = createGitHubSync({ ...github, mode: "managed" });
  const mirror = createSlackSync({
    mode: "managed",
    connector: "slack/test",
    slackChannels: {},
    fixtureSlack: () => ({}),
    slackDelivery: "board",
  });
  expect(Object.keys(managed)).toEqual(["github"]);
  expect(Object.keys(mirror)).toEqual(["slack"]);
  expect(Object.keys({ ...managed, ...mirror })).toEqual(["github", "slack"]);
});
