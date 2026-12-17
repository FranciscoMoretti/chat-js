import { expect, test } from "bun:test";
import { githubScope, threadRepos } from "../integrations/factory/lib/github";
import {
  placeholders,
  serviceRules,
  threadServices,
} from "../integrations/factory/lib/board/services";

const channels = {
  "team/api": "project/api",
  "team/web": "project/web",
  "team/ui": "project/web",
};

test("Board and Slack receive only repositories explicitly assigned to this channel", () => {
  const root = { channel: "project/web", labels: { repo: "team/api" } };
  const repos = threadRepos(root, channels);
  expect(githubScope(repos)).toEqual([
    {
      type: "github_app_installation",
      org: "team",
      repositories: ["web", "ui"],
    },
  ]);
  expect(
    threadRepos({ ...root, origin: { thread: "slack:C01:123" } }, channels)
  ).toEqual(repos);
  expect(threadRepos({ channel: "project/web/private" }, channels)).toEqual([]);
  expect(threadRepos({ ...root, deleted: true }, channels)).toEqual([]);
  expect(githubScope(threadRepos(null, channels))).toBeNull();
});

const scope = (thread: string) =>
  threadRepos({ channel: "project/web", origin: { thread } }, channels);

test("a GitHub import needs both the server-stamped source and a matching channel", () => {
  expect(scope("github:TEAM/Web:42:rc:8")).toEqual(["team/web"]);
  expect(scope("github:team/api:1")).toEqual([]);
  expect(scope("github:team/web")).toEqual([]);
  expect(scope("other:team/ui:4")).toEqual([]);
});

test("the worker gives service credentials only to explicitly named hosts in the selected channel", () => {
  const services = {
    issue: { env: "SERVICE_KEY", hosts: ["service.example.com"] },
  };
  const environment = { SERVICE_KEY: "only-at-egress" };
  const mapping = { "project/web": ["issue"] };
  const rules = (channel: string) =>
    serviceRules(threadServices(channel, mapping), environment, services);
  expect(rules("project/web")).toEqual({
    "service.example.com": [
      { transform: [{ headers: { authorization: "Bearer only-at-egress" } }] },
    ],
  });
  expect(rules("project/api")).toEqual({});
  expect(placeholders(environment, services)).toEqual({
    SERVICE_KEY: "from-the-network-policy",
  });
});
