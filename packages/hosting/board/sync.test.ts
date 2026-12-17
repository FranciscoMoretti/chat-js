import { expect, test } from "bun:test";
import { createGitHubSync } from "./direct-github";
import { createSlackSync } from "./sync";

test("previews and empty channel maps never open a Slack mirror", () => {
  expect(
    createSlackSync({
      mode: "managed",
      connector: "slack/test",
      slackChannels: {},
    })
  ).toEqual({});
  expect(
    createSlackSync({
      mode: "preview",
      connector: "slack/test",
      slackChannels: { "#team": "workspace/team" },
    })
  ).toEqual({});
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
    slackChannels: { "#team": "workspace/team" },
  });
  expect(Object.keys(managed)).toEqual(["github"]);
  expect(Object.keys(mirror)).toEqual(["slack"]);
  expect(Object.keys({ ...managed, ...mirror })).toEqual(["github", "slack"]);
});
