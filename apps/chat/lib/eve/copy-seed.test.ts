import { expect, it } from "vitest";
import { parseEveCopySeed } from "./copy-seed";

it("detaches captured native history and app-owned model provenance", () => {
  const history = {
    messages: [
      { role: "user", parts: [{ type: "text", text: "Read my notes" }] },
      {
        role: "assistant",
        modelId: "gateway/openai/model",
        parts: [
          {
            type: "tool",
            name: "readFile",
            input: { path: "notes.txt" },
            output: "notes",
          },
        ],
      },
    ],
  };
  const seed = parseEveCopySeed(history);
  expect(seed).toEqual(history);
  expect(seed).not.toBe(history);
});

it("rejects incomplete tools and runtime capabilities before accepting a capture", () => {
  const tool = { type: "tool", name: "readFile", input: {} };
  for (const part of [
    tool,
    { ...tool, output: "notes", error: "Failure" },
    { ...tool, output: "notes", approval: { id: "live-request" } },
    { ...tool, output: "notes", input: ["notes"] },
  ]) {
    expect(() =>
      parseEveCopySeed({ messages: [{ role: "assistant", parts: [part] }] })
    ).toThrow();
  }
  expect(() =>
    parseEveCopySeed({
      messages: [
        {
          role: "user",
          parts: [
            {
              type: "file",
              data: "eve-sandbox:/source/private.txt",
              mediaType: "text/plain",
            },
          ],
        },
      ],
    })
  ).toThrow();
  expect(() =>
    parseEveCopySeed({ messages: [], checkpoint: "runtime-state" })
  ).toThrow();
  expect(() =>
    parseEveCopySeed({
      messages: [{ role: "system", parts: [{ type: "text", text: "policy" }] }],
    })
  ).toThrow();
  expect(() =>
    parseEveCopySeed({
      messages: [
        {
          role: "user",
          parts: [{ type: "text", text: "x".repeat(8_388_608) }],
        },
      ],
    })
  ).toThrow("byte limit");
});
