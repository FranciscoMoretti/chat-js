import { wakeContext } from "./shared/board/thread-protocol";
import {
  authenticatedBoardThread,
  boardRuntime,
} from "../../../apps/board/agent/lib/board/session";
import { expect, test } from "bun:test";
import { channel } from "../../../apps/board/lib/project";
import { directTurnRefusals } from "../../../apps/board/agent/lib/board/vb-tool";
import { mentionsAgent } from "../../../apps/board/lib/board/mentions";

test("only prose mentions of the Board agent, its project or @agent request a reply", () => {
  const actor = "vercel:project:123";
  const matches = (text: string) => mentionsAgent(text, actor, "my-project");
  for (const text of [
    "cc @[vercel:project:123]",
    "~~~ts\n@other\n~~~~\n@agent",
    "Before ``a `nested` example`` and then @agent",
    "An unmatched `` delimiter leaves @agent in prose",
    "Hey @agent!",
    "Ask @[vercel:project:123+agent](today)",
    "@My-Project, help",
  ]) {
    expect(matches(text)).toBe(true);
  }
  for (const text of [
    "@[vercel:project:123+someone]",
    "![sample][@agent] [profile][@agent]\n\n[@agent]: https://example.com",
    "@agent-b",
    "@agent/person",
    "@other/agent",
    "person@agent.example",
    "`@agent`",
    "``sample ` @agent ` sample``",
    "``multiple\n@agent\nlines``",
    "````md\n```\n@agent\n````",
    "~~~md\n```\n@[vercel:project:123]\n```\n~~~",
    "> ~~~~\n> ~~~\n> @agent",
    "~~~unclosed\n@my-project",
    "```\n@[vercel:project:123]\n```",
  ]) {
    expect(matches(text)).toBe(false);
  }
});

const local = {
  authenticator: "board",
  principalType: "service",
  principalId: "board",
  attributes: { boardThread: "123" },
};
const runtime = { ...local, authenticator: "oidc", principalType: "runtime" };

test("Board accepts hosted runtime credentials only, and rejects untrusted thread attributes", () => {
  expect(boardRuntime(runtime)).toBe(true);
  for (const auth of [
    { ...runtime, principalType: "user" },
    { ...runtime, principalType: "service" },
    { ...runtime, authenticator: "another-channel" },
    { ...local, authenticator: "another-channel" },
  ]) {
    expect(boardRuntime(auth)).toBe(false);
    expect(
      authenticatedBoardThread({ auth: { current: auth, initiator: auth } })
    ).toBeUndefined();
  }
  const threadId = "msg_A7-x9_1";
  const managed = { ...runtime, attributes: { boardThread: threadId } };
  expect(wakeContext.safeParse({ board: { thread: threadId } }).success).toBe(
    true
  );
  expect(
    authenticatedBoardThread({ auth: { current: managed, initiator: managed } })
  ).toBe(threadId);
  for (const thread of [
    "msg_",
    "msg_123/other",
    "0",
    "",
    "123/other",
    "../123",
    "not-a-thread",
    "001",
    ["123"],
  ]) {
    expect(wakeContext.safeParse({ board: { thread } }).success).toBe(false);
    const auth = { ...runtime, attributes: { boardThread: thread } };
    expect(
      authenticatedBoardThread({ auth: { current: auth, initiator: auth } })
    ).toBeUndefined();
  }
});

test("only a root Board worker binds Board publication to its authenticated thread", () => {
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

test("a direct turn refuses post as a reply alias, including flags and reply IDs", () => {
  for (const args of [
    ["post", "123", "answer"],
    ["post", "#456", "answer"],
    ["--json", "post", "123", "answer"],
    ["post", "--no-sync", "456", "answer"],
    ["post", "--attach", channel("uploads"), "123", "answer"],
  ]) {
    expect(directTurnRefusals(args)).toContain("post");
  }
  expect(
    directTurnRefusals(["post", channel("feedback"), "New feedback"])
  ).toEqual(["reply"]);
});
