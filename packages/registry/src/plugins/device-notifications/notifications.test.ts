import { expect, test } from "bun:test";
import {
  notificationTopic,
  recordNotice,
} from "./integrations/board/notifications";

const message = {
  id: "42",
  channel: "docs",
  text: "Welcome to Board",
  re: null,
};
const event = {
  type: "message.posted",
  payload: { by: { actor: "ada" } },
  cursor: "100",
  message,
} as const;
test("Board notifications target another actor, ignoring text in code", () => {
  expect(notificationTopic(event, "lee")).toBeNull();
  const mention = (text: string) =>
    notificationTopic({ ...event, message: { ...message, text } }, "lee");
  expect(mention("Hey @[lee]")).toBe("mentions");
  expect(mention("See `@[lee]`")).toBeNull();
  expect(mention("Read @[leena]")).toBeNull();
  const reply = { ...event, message: { ...message, re: "3" } };
  expect(notificationTopic(reply, "lee")).toBe("replies");
  expect(notificationTopic(reply, "ada")).toBeNull();
  expect(
    notificationTopic(
      { ...reply, message: { ...reply.message, text: "Thanks @[lee]" } },
      "lee"
    )
  ).toBe("mentions");
});

test("only a personal task assignment by another actor is eligible", () => {
  for (const type of ["task.created", "task.assigned"] as const) {
    const task = { ...event, type, payload: { ...event.payload, for: "lee" } };
    expect(notificationTopic(task, "lee")).toBe("tasks");
    expect(notificationTopic(task, "bea")).toBeNull();
    expect(
      notificationTopic(
        { ...task, payload: { ...task.payload, for: "ada" } },
        "ada"
      )
    ).toBeNull();
  }
});

test("reconnected streams skip a delivered notice even after newer events", () => {
  const first = recordNotice(null, "event-1");
  const second = recordNotice(first, "event-2");
  expect(second).not.toBeNull();
  expect(recordNotice(second, "event-1")).toBeNull();
  expect(recordNotice(second, "event-2")).toBeNull();
});
