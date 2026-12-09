import { expect, test } from "bun:test";
import {
  directMentionHistoryId,
  replyAfterAttachment,
  replyAfterDelivery,
} from "../../../apps/board/scaffold/integrations/factory/agent/lib/direct-reply";

const caller = {
  authenticator: "factory-board",
  principalId: "factory",
  principalType: "service",
};
const thread = "board-thread";
const marker = directMentionHistoryId(caller, thread);
const mention = {
  turnId: "turn",
  deliveryId: "mention",
  history: [{ id: marker }],
};
const ambient = {
  turnId: mention.turnId,
  deliveryId: "ambient",
  parts: [{ kind: "text", text: marker }],
};

test("a queued mention survives a later ambient delivery sharing the same auth", () => {
  expect(replyAfterDelivery(null, ambient, caller, thread)).toBeNull();
  const pending = replyAfterDelivery(null, mention, caller, thread);
  expect(pending?.deliveryId).toBe(mention.deliveryId);
  expect(replyAfterDelivery(pending, ambient, caller, thread)).toBe(pending);
  expect(
    replyAfterDelivery(null, mention, caller, "another-thread")
  ).toBeNull();
  expect(
    replyAfterDelivery(
      null,
      mention,
      { ...caller, principalId: "other" },
      thread
    )
  ).toBeNull();
});

test("a steered mention can get its own answer after an attachment in the same turn", () => {
  const first = replyAfterDelivery(null, mention, caller, thread);
  if (!first) {
    throw new Error("expected a direct mention");
  }
  const attached = replyAfterAttachment(first, first);
  expect(attached?.attached).toBe(true);
  expect(replyAfterDelivery(attached, mention, caller, thread)).toBe(attached);
  expect(replyAfterDelivery(attached, ambient, caller, thread)).toBe(attached);

  const second = replyAfterDelivery(
    attached,
    { ...mention, deliveryId: "next" },
    caller,
    thread
  );
  expect(second).toEqual({ ...first, deliveryId: "next", attached: false });
  expect(replyAfterAttachment(second, first)).toBe(second);
});
