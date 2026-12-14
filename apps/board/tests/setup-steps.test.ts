import { expect, test } from "bun:test";
import { repoName } from "../integrations/factory/lib/onboard";
import { selfHostedSteps, stepsView } from "../integrations/factory/lib/setup";

const repoChannels = { "team/app": "rsi" };
const repo = repoName("https://github.com/team/app.git");

test("self-hosted setup reports the local GitHub app and only the requested mapping", () => {
  expect(selfHostedSteps(repoChannels, repo, true)).toMatchObject({
    asked: { onboarded: true, repo: "team/app", channel: "rsi" },
    steps: [{ title: "GitHub App", done: true }],
  });
  expect(selfHostedSteps(repoChannels, null, false)).not.toHaveProperty(
    "asked"
  );
  expect(repoName("team/app/issues/42")).toBeNull();
});

test("managed setup filters tasks and reports repository counts without disclosing other names", () => {
  const result = stepsView(
    {
      steps: [
        {
          id: "github",
          title: "GitHub",
          tasks: [
            { label: "Connect", done: true },
            { label: "Check app", repository: "team/app", done: false },
            { label: "Check private", repository: "team/private", done: false },
          ],
        },
      ],
      found: { me: null, waiting: 1, unmapped: ["team/private"] },
    },
    { repoChannels, slackChannels: {} },
    repo
  );
  expect(result).toEqual({
    repos: { onboarded: 1, waiting: 1 },
    asked: { onboarded: true, repo: "team/app", channel: "rsi", slack: null },
    steps: [
      {
        title: "GitHub",
        optional: false,
        done: false,
        tasks: [
          { label: "Connect", done: true },
          { label: "Check app", done: false },
        ],
      },
    ],
  });
});
