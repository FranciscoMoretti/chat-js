import { expect, expectTypeOf, it } from "vitest";
import {
  branchId,
  sessionId,
  operationId,
  turnId,
  messageId,
  nodeId,
  chatId,
  forkAttempt,
  reduceIntent,
  createAttempt,
} from "./conversation-intent";
import type {
  CancellationTarget,
  ForkTarget,
  ForkState,
  CreationRequest,
} from "./conversation-intent";
import { initialSelection, navigate } from "./conversation-navigation";

const branch = branchId.parse("source");
const request = {
  operationId: "11111111-1111-4111-8111-111111111111",
  fork: { branchId: branch, beforeMessageId: "prompt" },
  forkKind: "edit",
  message: "invoice",
} satisfies CreationRequest;
const attempt = forkAttempt(request, branch);
const { id } = attempt;
const stale = operationId.parse("22222222-2222-4222-8222-222222222222");
const failure = { kind: "unconfirmed", notice: "Check status" } as const;
const draft: ForkState = { kind: "draft" };
it("separates identities at compile time and rejects mismatched storage", () => {
  const session = sessionId.parse("source");
  const turn = turnId.parse("prompt");
  const message = messageId.parse("prompt");
  const chat = chatId.parse("source");
  expectTypeOf({ kind: "edit" as const, branch }).not.toExtend<ForkTarget>();
  expectTypeOf({
    kind: "edit" as const,
    branch,
    message: turn,
  }).not.toExtend<ForkTarget>();
  expectTypeOf({
    kind: "edit" as const,
    branch: chat,
    message,
  }).not.toExtend<ForkTarget>();
  expectTypeOf({ branch, session }).not.toExtend<CancellationTarget>();
  expectTypeOf({
    branch,
    session: id,
    turn,
  }).not.toExtend<CancellationTarget>();
  expectTypeOf({ branch, session, turn }).toExtend<CancellationTarget>();
  expect(() => forkAttempt(request, "other", true)).toThrow();
  expect(() =>
    forkAttempt({ ...request, fork: { branchId: branch } }, branch)
  ).toThrow();
  expect(() => createAttempt(request)).toThrow();
  expect(() => operationId.parse("invalid")).toThrow();
});
it("preserves a restored operation through retry and ignores stale completions", () => {
  const restored = reduceIntent(draft, { kind: "restore", attempt, failure });
  expect(reduceIntent(restored, { kind: "retry", id: stale })).toBe(restored);
  const sending = reduceIntent(restored, { kind: "retry", id });
  expect(sending).toEqual({ kind: "submitting", attempt });
  if (sending.kind !== "submitting") {
    throw new Error("Missing submission");
  }
  expect(sending.attempt.request).toBe(request);
  expect(reduceIntent(sending, { kind: "bind", id: stale })).toBe(sending);
  const bound = reduceIntent(sending, { kind: "bind", id });
  expect(reduceIntent(bound, { kind: "fail", id, failure })).toBe(bound);
  expect(reduceIntent(bound, { kind: "restore", attempt, failure })).toBe(
    bound
  );
  expect(reduceIntent(bound, { kind: "submit", attempt })).toBe(bound);
});
it("requires a fresh draft after definitive rejection", () => {
  const sending = reduceIntent(draft, { kind: "submit", attempt });
  const rejected = reduceIntent(sending, {
    kind: "fail",
    id,
    failure: { kind: "rejected", notice: "Unavailable" },
  });
  expect(reduceIntent(rejected, { kind: "retry", id })).toBe(rejected);
  expect(reduceIntent(rejected, { kind: "discard", id })).toEqual(draft);
});
it("ignores stale readiness even when the user navigates back to the same target", () => {
  const first = navigate(initialSelection("root", false), {
    kind: "select",
    branch,
  });
  const back = navigate(navigate(first, { kind: "leave" }), {
    kind: "select",
    branch,
  });
  const ready = {
    kind: "ready",
    branch,
    cursor: nodeId.parse("tail"),
    revision: first.revision,
  } as const;
  expect(navigate(back, ready)).toBe(back);
  expect(navigate(back, { ...ready, revision: back.revision })).toMatchObject({
    branch,
    kind: "follow",
  });
});
