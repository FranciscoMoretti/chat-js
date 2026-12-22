import { expect, it } from "vitest";
import { resolveTurnModels } from "./turn-models";

const TurnModelPicker = () => null;

it("a picker changes only the operations it supplies", () => {
  const picker = resolveTurnModels({ TurnModelPicker });
  expect(picker.TurnModelPicker).toBe(TurnModelPicker);
  expect(picker.selectedModelIds("one")).toEqual(["one"]);
  expect(picker.selectedModelIds({ many: 2 })).toEqual([]);
  expect(resolveTurnModels().selectedModelIds("one")).toEqual(["one"]);
  const comparison = resolveTurnModels({
    TurnModelPicker,
    selectedModelIds: () => ["a", "a"],
  });
  expect(comparison.selectedModelIds({ a: 2 })).toEqual(["a", "a"]);
  expect(picker.selectedModelIds("two")).toEqual(["two"]);
});
