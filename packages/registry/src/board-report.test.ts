import { expect, test } from "bun:test";
import { rejects } from "node:assert/strict";
import {
  publishBoardReport,
  reportDestination,
} from "./plugins/research-reports/apps/board/report";
import { publishBoardText } from "../../../apps/board/agent/lib/board/publish-text";
import { resolveProject } from "../project-plan";
import { pluginItems } from "./plugins/catalog";
import research from "./tools/deep-research/item";
import { researchResult } from "./tools/deep-research/src/agent/lib/research/schemas";

const identity = {
  authenticator: "board",
  principalType: "service",
  principalId: "factory",
  attributes: { boardThread: "123" },
};
const session = { id: "s1", auth: { current: identity, initiator: identity } };
const origin = () => {
  const destination = reportDestination(session);
  if (!destination) {
    throw new Error("Missing destination");
  }
  return destination;
};
const unexpectedSend = () => {
  throw new Error("unexpected delivery");
};
const callId = "c/1";
const output = {
  format: "report",
  path: "/workspace/reports/run-c%2F1/report.md",
  callId,
  title: "Brief",
  mediaType: "text/markdown",
} as const;
const fixture = (text = "Report") => ({
  callId,
  destination: origin(),
  session,
  outcome: "completed",
  output: researchResult(output),
  getSandbox: async () =>
    await Promise.resolve({
      resolvePath: (path: string) => `/workspace/${path}`,
      readTextFile: async () => await Promise.resolve(text),
    }),
});

test("native report selection stays native for every starter", () => {
  const selected = {
    eve: ["@chatjs/deep-research", "tool/bash"],
    plugins: [],
    tools: [],
  };
  expect(resolveProject(selected).distribution).toMatchObject({
    tools: [],
    eve: selected.eve,
  });
  expect(
    resolveProject({ ...selected, app: { kind: "none" } }).distribution.tools
  ).toEqual([]);
  expect(
    resolveProject({
      ...selected,
      app: { kind: "board", backend: "managed" },
    }).distribution.tools
  ).toEqual([]);
});

test("progress, questions, failures and changed destinations never open the sandbox", async () => {
  const input = {
    ...fixture(),
    getSandbox: () => {
      throw new Error("unexpected sandbox read");
    },
  };
  const other = { ...identity, principalId: "other" };
  const moved = { ...identity, attributes: { boardThread: "456" } };
  const ignored = [
    { outcome: "failed" },
    { output: researchResult({ format: "progress" }) },
    {
      output: researchResult({
        format: "clarifying_questions",
        answer: "Which year?",
      }),
    },
    { session: { ...session, parent: { id: "parent" } } },
    { session: { ...session, auth: { current: other, initiator: identity } } },
    { session: { ...session, auth: { current: other, initiator: other } } },
    { session: { ...session, auth: { current: moved, initiator: moved } } },
  ];
  expect(
    await Promise.all(
      ignored.map(
        async (change) =>
          await publishBoardReport({ ...input, ...change }, unexpectedSend)
      )
    )
  ).toEqual([
    "skipped",
    "skipped",
    "skipped",
    "rejected",
    "rejected",
    "rejected",
    "rejected",
  ]);
});

test("Board delivers valid Markdown regardless of the producer's display title", async () => {
  const posts: string[] = [];
  const status = await publishBoardReport(
    {
      ...fixture("# Findings"),
      output: researchResult({ ...output, title: " " }),
    },
    async ({ text }) => {
      posts.push(text);
      await Promise.resolve();
    }
  );
  expect(status).toBe("accepted");
  expect(posts).toEqual(["# Findings"]);
});

test("rejects foreign paths and calls and distinguishes missing and over-limit reports", async () => {
  expect(
    await publishBoardReport(
      {
        ...fixture(),
        output: researchResult({ ...output, path: "/workspace/private.md" }),
      },
      unexpectedSend
    )
  ).toBe("rejected");
  expect(
    await publishBoardReport(
      { ...fixture(), callId: "different" },
      unexpectedSend
    )
  ).toBe("rejected");
  expect(await publishBoardReport(fixture(""), unexpectedSend)).toBe("missing");
  expect(
    await publishBoardReport(fixture("x".repeat(72_001)), unexpectedSend)
  ).toBe("too-large");
});

test("replaying a partially posted report reuses the same keyed parts, including Unicode boundaries", async () => {
  const text = `${"x".repeat(8999)}🌍${"a".repeat(9002)}`;
  const replies = new Map<string, string>();
  const calls: string[] = [];
  let blocked = true;
  const post = async () => {
    await publishBoardReport(fixture(text), async (report) => {
      await publishBoardText({
        ...report,
        reply: async (thread, message) => {
          expect(thread).toBe("123");
          calls.push(message.id);
          if (blocked && replies.size === 1) {
            throw new Error("offline");
          }
          replies.set(message.id, message.text);
          await Promise.resolve();
        },
      });
    });
  };
  await rejects(post(), /offline/u);
  blocked = false;
  await post();
  expect(calls[0]).toBe(calls[2]);
  expect(replies.size).toBe(3);
  expect(
    [...replies.values()]
      .map((part) => part.replace(/^\*\*Report · part \d+\*\*\n\n/u, ""))
      .join("")
  ).toBe(text);
});

test("the report integrations pin a workflow that supports their execution identities", () => {
  const reports = pluginItems.filter(
    (item) => item.meta.chatjs.id === "research-reports"
  );
  expect(reports).toHaveLength(2);
  for (const plugin of reports) {
    const { nativeTool, requiresApp } = plugin.meta.chatjs;
    expect(nativeTool).toEqual({
      source: `@chatjs/${research.id}`,
      name: "deepResearch",
    });
    expect(
      research.tools?.some(
        (entry) =>
          entry.workflow === true && entry.toolExport === nativeTool?.name
      )
    ).toBe(true);
    expect(research.publication?.executionIdentities).toContain(
      requiresApp === "board" ? "service" : "user"
    );
  }
});
