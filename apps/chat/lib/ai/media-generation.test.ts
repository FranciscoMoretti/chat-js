import { expect, test, vi } from "vitest";
import { withMediaGeneration } from "@/chatjs/shared/media/media-generation";

vi.mock("@/chatjs/shared/chat/generated-files", () => ({
  eveGeneratedFileUploader: () =>
    vi.fn().mockRejectedValue(new Error("storage credentials")),
}));
vi.mock("@/chatjs/shared/media/tool-models", () => ({
  eveToolModelProvider: {},
}));
vi.mock("@/lib/ai/model-catalog", () => ({
  loadModelCatalog: vi.fn().mockResolvedValue([]),
}));

test("a failed media upload preserves provider cost without exposing storage errors", async () => {
  const result = await withMediaGeneration(
    {
      callId: "call",
      toolName: "generateVideo",
      abortSignal: new AbortController().signal,
      session: {
        id: "session",
        turn: { id: "turn", sequence: 1 },
        auth: {
          current: {
            authenticator: "chatjs-gateway",
            principalId: "owner",
            principalType: "user",
            attributes: { modelId: "test-model" },
          },
          initiator: null,
        },
      },
    },
    async ({ costAccumulator, selectedModel, storeFile }) => {
      expect(selectedModel).toBe("test-model");
      costAccumulator.addAPICost("generateVideo", 50);
      await storeFile("sample.mp4", Buffer.from("video"), "video/mp4");
      return { ok: true };
    }
  );
  expect(result).toMatchObject({
    error: "The tool did not complete.",
    output: null,
    usage: { costUsd: 0.5 },
  });
});
