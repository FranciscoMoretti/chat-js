import { expect, test } from "bun:test";
import { matchesLabel, parseLabels } from "./labels";

test("label values can include equals and reserved keys cannot be submitted", () => {
  expect(parseLabels("priority=high, value=a=b")).toEqual({
    priority: "high",
    value: "a=b",
  });
  expect(matchesLabel("type=a=b|c", { type: "a=b" })).toBe(true);
  expect(matchesLabel("type=c", { type: "a=b" }, { type: "c" })).toBe(true);
  expect(matchesLabel("type=a", { type: "a=b" })).toBe(false);
  expect(() => parseLabels("board.task=completed")).toThrow();
});
