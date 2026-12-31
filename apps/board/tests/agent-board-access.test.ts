import { wakeContext } from "../chatjs/shared/board/thread-protocol";
import {
  authenticatedBoardThread,
  deliveryThread,
  boardSession,
} from "../agent/lib/board/session";
import { expect, test } from "bun:test";
import { board } from "@vercel/board";
import { runVb } from "../agent/lib/board/vb-tool";

const files = () => {
  throw new Error("Unexpected sandbox access");
};

test("the worker's Board CLI cannot edit or delete another profile's messages", async () => {
  const handle = board({ url: "http://127.0.0.1:1" });
  const results = await Promise.all([
    runVb(handle, ["edit", "42", "replacement"], files, "42"),
    runVb(handle, ["--json", "delete", "42"], files, "42", ["reply"]),
  ]);
  for (const result of results) {
    expect(result.ok).toBe(false);
    expect(result.text).toContain("isn't available here");
  }
});

test("only team wakes can omit the entire private destination", () => {
  const thread = "12";
  expect(wakeContext.parse({ board: { thread } }).board.thread).toBe(thread);
  const destination = { workspace: crypto.randomUUID(), userId: "owner" };
  expect(() => wakeContext.parse({ board: { thread, destination } })).toThrow();
});

test("private replies bind a shared thread and authorize each current member independently", () => {
  const workspace = crypto.randomUUID();
  const identity = {
    authenticator: "board",
    principalType: "service",
    principalId: "worker",
    attributes: {
      boardThread: "12",
      boardAddress: "a".repeat(64),
      boardWorkspace: workspace,
      boardUser: "owner",
      boardMembership: "first",
    },
  };
  const session = { auth: { current: identity, initiator: identity } };
  expect(deliveryThread(session)).toBe("12");
  expect(authenticatedBoardThread(session)).toBeUndefined();
  expect(boardSession(session)).toEqual({
    kind: "workspace",
    thread: "12",
    destination: {
      workspace,
      userId: "owner",
      membershipId: "first",
    },
  });
  expect(boardSession({ ...session, parent: {} })?.kind).toBe("invalid");
  const second = {
    ...identity,
    attributes: {
      ...identity.attributes,
      boardUser: "another",
      boardMembership: "second",
    },
  };
  expect(
    boardSession({ auth: { current: second, initiator: identity } })
  ).toMatchObject({
    kind: "workspace",
    destination: { userId: "another", membershipId: "second" },
  });
  const invalidChanges: Record<string, string>[] = [
    { boardWorkspace: crypto.randomUUID() },
    { boardUser: "" },
    { boardAddress: "" },
    { boardAddress: "b".repeat(64) },
    { boardAgentId: crypto.randomUUID() },
    { boardMembership: "" },
  ];
  for (const change of invalidChanges) {
    const current = {
      ...identity,
      attributes: { ...identity.attributes, ...change },
    };
    expect(boardSession({ auth: { current, initiator: identity } })?.kind).toBe(
      "invalid"
    );
  }
});
