import { authenticatedBoardThread } from "../../../apps/board/scaffold/integrations/factory/agent/lib/board";
import { rejects } from "node:assert/strict";
import { expect, mock, test } from "bun:test";
import { toolOutputSchema } from "../../../apps/chat/lib/eve/tool-result";
import { researchResult } from "./tools/deep-research/agent/lib/research/schemas";
import { publishBoardResearch } from "../../../apps/board/scaffold/integrations/factory/agent/lib/research-report";

const local = {
  authenticator: "factory-board",
  principalType: "service",
  principalId: "factory",
  attributes: { boardThread: "123" },
};
const runtime = { ...local, authenticator: "oidc", principalType: "runtime" };

test("only a root Factory worker binds Board publication to its authenticated thread", () => {
  for (const identity of [local, runtime]) {
    expect(
      authenticatedBoardThread({
        auth: { initiator: identity, current: identity },
      })
    ).toBe("123");
    expect(
      authenticatedBoardThread({
        auth: { initiator: { ...identity, attributes: {} }, current: identity },
      })
    ).toBe("123");
    expect(
      authenticatedBoardThread({
        parent: {},
        auth: { initiator: identity, current: identity },
      })
    ).toBeUndefined();
    for (const current of [
      { ...identity, principalType: "user" },
      { ...identity, principalId: "someone-else" },
      { ...identity, attributes: { boardThread: "234" } },
    ]) {
      expect(
        authenticatedBoardThread({ auth: { initiator: identity, current } })
      ).toBeUndefined();
    }
  }
});

const reportPath = "/sandbox/research/run-call1/report.md";
const fixture = (markdown: string) => ({
  output: researchResult({
    format: "report",
    title: "Research",
    path: reportPath,
  }),
  callId: "call1",
  sessionId: "session1",
  thread: "123",
  getSandbox: mock(
    async () =>
      await Promise.resolve({
        resolvePath: (path: string) => `/sandbox/${path}`,
        readTextFile: async ({ path }: { path: string }) =>
          path === reportPath ? await Promise.resolve(markdown) : null,
      })
  ),
});

test("the same report receipt reaches Chat and an idempotent Board reply after partial publication", async () => {
  const run = fixture(`${"a".repeat(8999)}🌲${"b".repeat(250)}`);
  expect(toolOutputSchema.parse(run.output).output).toEqual(run.output.output);
  const sent = new Map<string, string>();
  let interrupted = true;
  const reply = async (
    thread: string,
    message: { id: string; text: string }
  ) => {
    expect(thread).toBe("123");
    if (sent.size === 1 && interrupted) {
      interrupted = false;
      throw new Error("temporary outage");
    }
    if (sent.has(message.id)) {
      expect(sent.get(message.id)).toBe(message.text);
    }
    sent.set(message.id, message.text);
    await Promise.resolve();
  };
  await rejects(publishBoardResearch({ ...run, reply }), /temporary outage/u);
  await publishBoardResearch({ ...run, reply });
  await publishBoardResearch({ ...run, reply });
  expect(sent.size).toBe(2);
  expect([...sent.values()][0]).toEndWith("🌲");
  expect([...sent.values()][1]).toStartWith(
    "**Research report · part 2**\n\nb"
  );
});

test("the longest supported Unicode report fits eight ordered Board replies", async () => {
  const report = `${"a".repeat(8999)}🌲${"b".repeat(62_999)}`;
  const parts: string[] = [];
  await publishBoardResearch({
    ...fixture(report),
    reply: async (_thread, { text }) => {
      expect(text.length).toBeLessThan(10_000);
      const prefix = `**Research report · part ${parts.length + 1}**\n\n`;
      expect(text).toStartWith(prefix);
      parts.push(text.slice(prefix.length));
      await Promise.resolve();
    },
  });
  expect(parts).toHaveLength(8);
  expect(parts.join("")).toBe(report);
});

test("a lost Board response retries with the exact same message", async () => {
  const run = fixture("Completed report.");
  const attempts: { id: string; text: string }[] = [];
  await publishBoardResearch({
    ...run,
    reply: async (_thread, message) => {
      attempts.push(message);
      if (attempts.length === 1) {
        throw new TypeError("fetch failed");
      }
      await Promise.resolve();
    },
  });
  expect(attempts).toHaveLength(2);
  expect(attempts[1]).toEqual(attempts[0]);
});

test("progress and clarification do not publish, and invalid paths and oversized results fail before a write", async () => {
  const run = fixture("a".repeat(72_001));
  const reply = mock(() => {
    throw new Error("unexpected Board write");
  });
  await Promise.all(
    [
      researchResult({ format: "progress" }),
      researchResult({
        format: "clarifying_questions",
        answer: "Please clarify.",
      }),
    ].map(async (output) => {
      await publishBoardResearch({ ...run, output, reply });
    })
  );
  expect(run.getSandbox).not.toHaveBeenCalled();
  const other = researchResult({
    format: "report",
    title: "Other",
    path: "/sandbox/private.md",
  });
  await rejects(
    publishBoardResearch({ ...run, output: other, reply }),
    /path/u
  );
  await rejects(publishBoardResearch({ ...run, reply }), /publication limit/u);
  expect(reply).not.toHaveBeenCalled();
});
