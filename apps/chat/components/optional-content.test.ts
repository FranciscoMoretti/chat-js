import { describe, expect, test } from "vitest";
import { hasCustomContent } from "./custom-content";

describe("optional UI content", () => {
  test("omits chrome for every historically falsy React child", () => {
    for (const value of [null, undefined, false, "", 0, -0, 0n, Number.NaN]) {
      expect(hasCustomContent(value)).toBe(false);
    }
  });

  test("preserves custom content including whitespace and empty collections", () => {
    for (const value of [true, " ", "title", 1, -1, 1n, [], Infinity]) {
      expect(hasCustomContent(value)).toBe(true);
    }
  });
});
