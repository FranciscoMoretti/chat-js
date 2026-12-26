import {
  authenticatedBoardThread,
  deliveryThread,
  privateDestination,
  wakeContext,
} from "../agent/lib/board";
import { expect, test } from "bun:test";
import { board } from "@vercel/board";
import { runVb } from "../agent/lib/vb-tool";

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

test("private replies bind the original workspace and account without legacy tool access", () => {
  const workspace = crypto.randomUUID();
  const identity = {
    authenticator: "board",
    principalType: "service",
    principalId: "worker",
    attributes: {
      boardThread: "12",
      boardWorkspace: workspace,
      boardUser: "owner",
      boardMembership: "first",
    },
  };
  const session = { auth: { current: identity, initiator: identity } };
  expect(deliveryThread(session)).toBe("12");
  expect(authenticatedBoardThread(session)).toBeUndefined();
  expect(privateDestination(session)).toEqual({
    workspace,
    userId: "owner",
    membershipId: "first",
  });
  expect(() => privateDestination({ ...session, parent: {} })).toThrow();
  for (const change of [
    { boardWorkspace: crypto.randomUUID() },
    { boardUser: "another" },
    { boardMembership: "rejoined" },
    { boardMembership: "" },
  ]) {
    const current = {
      ...identity,
      attributes: { ...identity.attributes, ...change },
    };
    expect(() =>
      privateDestination({ auth: { current, initiator: identity } })
    ).toThrow();
  }
});
