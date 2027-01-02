import { expect, it, vi } from "vitest";
import { suggestTitle } from "@/chatjs/plugins/ai-titles/generate-title";
import { textModel } from "../../tests/helpers/text-model";

it("needs only the message and the bound title operations, and accepts a lost rename race", async () => {
  const model = textModel("“How Rain Forms”");
  const title = {
    isPending: vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true),
    resolveModel: vi.fn().mockResolvedValue(model),
    suggest: vi.fn().mockResolvedValue(false),
  };
  const input = { message: "What is rain?", title };
  await suggestTitle(input, "fixture/fast");
  expect(title.resolveModel).not.toHaveBeenCalled();
  await suggestTitle(input, "fixture/fast");
  expect(title.suggest).toHaveBeenCalledExactlyOnceWith("How Rain Forms");
  expect(model.doGenerateCalls).toHaveLength(1);
});
