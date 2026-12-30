import { expect, it } from "vitest";
import { nativeBranchHistory } from "../../agent/lib/chat/branch-history";

it("passes captured history in order and keeps application metadata out of EVE", () => {
  const file = {
    type: "file" as const,
    data: "https://app.test/api/files/owned",
    mediaType: "application/pdf",
    filename: "notes.pdf",
  };
  const tool = {
    type: "tool" as const,
    name: "readFile",
    input: { path: "notes.pdf" },
    output: "Original notes",
  };
  expect(
    nativeBranchHistory({
      messages: [
        {
          role: "user",
          metadata: { chatjs: { selectedTool: "generateImage" } },
          parts: [file],
        },
        { role: "assistant", parts: [] },
        { role: "assistant", modelId: "private/model", parts: [tool] },
      ],
    })
  ).toEqual([
    { id: "0", role: "user", parts: [file] },
    { id: "2", role: "assistant", parts: [tool] },
  ]);
});

it("permits an empty prefix when replacing the first message", () => {
  expect(nativeBranchHistory({ messages: [] })).toEqual([]);
});
