import { expect, test } from "bun:test";
import {
  expandMentions,
  mentionAt,
  readableMentions,
} from "../lib/workspace/mentions";

test("selected mentions bind only the full selected handle, including after a line break", () => {
  const actor = "project:docs+m-ada";
  const draft = "Hi @ada and @adalyn\n@ada";
  const text = expandMentions(draft, new Map([["ada", actor]]));
  expect(text).toBe(`Hi @[${actor}] and @adalyn\n@[${actor}]`);
  expect(
    readableMentions(text, [
      { actor, kind: "person", name: "Ada", handle: "m-ada" },
    ])
  ).toBe(draft);
  expect(mentionAt("ada@example", 11)).toBeUndefined();
  expect(mentionAt("hi @Ada", 7)).toEqual({ start: 3, end: 7, query: "ada" });
});
