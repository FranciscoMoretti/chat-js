import { emptySessionView, foldEvents, idle } from "eve/events";
import { expect, test } from "vitest";
import { followEveConversation } from "./follow-conversation";

const eventPosition = (line: number) => ({
  at: "2026-11-29T12:00:00Z",
  position: { line, index: 0 },
});

test("follows a cold branch through its first turn and releases settled streams", () => {
  const cold = foldEvents(emptySessionView(), [
    { type: "session.started", data: {}, meta: eventPosition(0) },
  ]);
  expect(idle(cold)).toBe(true);
  expect(followEveConversation(cold)).toBe(true);

  const active = foldEvents(cold, [
    {
      type: "turn.started",
      data: {
        cause: { type: "delivery", deliveryId: "delivery" },
        follows: null,
        turnId: "turn_1",
      },
      meta: eventPosition(1),
    },
  ]);
  expect(followEveConversation(active)).toBe(true);

  const settled = foldEvents(active, [
    {
      type: "turn.settled",
      data: { outcome: "completed", turnId: "turn_1" },
      meta: eventPosition(2),
    },
  ]);
  expect(followEveConversation(settled)).toBe(false);

  const endedBeforeDelivery = foldEvents(cold, [
    {
      type: "session.ended",
      data: { outcome: "completed" },
      meta: eventPosition(1),
    },
  ]);
  expect(followEveConversation(endedBeforeDelivery)).toBe(false);
});
