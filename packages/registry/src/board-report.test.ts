import { expect, test } from "bun:test";
import { rejects } from "node:assert/strict";
import {
  boardReport,
  reportDestination,
} from "../../../apps/board/agent/lib/report";
import { publishBoardText } from "../../../apps/board/agent/lib/publish-text";
import { resolveProject } from "../project-plan";
import { distributeReports, threadReportTools } from "../report-capabilities";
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

test("only installed producers may request channel delivery, and only Chat installs the account variant", () => {
  const selected = {
    eve: ["@chatjs/deep-research", "tool/bash"],
    plugins: [],
    tools: [],
  };
  expect(threadReportTools([])).toEqual([]);
  expect(threadReportTools(["@acme/deep-research"])).toEqual([]);
  expect(threadReportTools(selected.eve)).toEqual(["deepResearch"]);
  expect(resolveProject(selected).distribution).toMatchObject({
    tools: ["@chatjs/deep-research"],
    eve: ["tool/bash"],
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
      ignored.map(async (change) => await boardReport({ ...input, ...change }))
    )
  ).toEqual(Array.from({ length: ignored.length }));
});

test("Board delivers valid Markdown regardless of the producer's display title", async () => {
  const report = await boardReport({
    ...fixture("# Findings"),
    output: researchResult({ ...output, title: " " }),
  });
  expect(report?.text).toBe("# Findings");
});

test("rejects foreign paths, different calls, missing reports and over-limit reports", async () => {
  await rejects(
    boardReport({
      ...fixture(),
      output: researchResult({ ...output, path: "/workspace/private.md" }),
    }),
    /workspace/u
  );
  await rejects(
    boardReport({ ...fixture(), callId: "different" }),
    /mismatch/u
  );
  await rejects(boardReport(fixture("")), /Missing/u);
  await rejects(boardReport(fixture("x".repeat(72_001))), /limit/u);
});

test("replaying a partially posted report reuses the same keyed parts, including Unicode boundaries", async () => {
  const text = `${"x".repeat(8999)}🌍${"a".repeat(9002)}`;
  const report = await boardReport(fixture(text));
  if (!report) {
    throw new Error("Expected report");
  }
  const replies = new Map<string, string>();
  const calls: string[] = [];
  let blocked = true;
  const post = async () => {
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

test("a second trusted producer can use both destinations without matching by tool name", () => {
  const producer = {
    publication: {
      contractVersion: 1,
      format: "report",
      executionIdentities: ["user", "service"],
    } as const,
    source: "@chatjs/review",
    tool: "review",
  };
  const selection = { eve: [producer.source], plugins: [], tools: [] };
  expect(threadReportTools(selection.eve)).toEqual([]);
  expect(threadReportTools(selection.eve, [producer])).toEqual(["review"]);
  expect(distributeReports(selection, "account", [producer]).tools).toEqual([
    producer.source,
  ]);
  expect(distributeReports(selection, "thread", [producer])).toBe(selection);
});
