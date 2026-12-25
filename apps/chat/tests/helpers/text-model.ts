import { MockLanguageModelV4 } from "ai/test";

export const textModel = (text: string, gateway?: Record<string, string>) =>
  new MockLanguageModelV4({
    doGenerate: async () =>
      await Promise.resolve({
        content: [{ text, type: "text" as const }],
        finishReason: { raw: "stop", unified: "stop" as const },
        providerMetadata: gateway ? { gateway } : undefined,
        usage: {
          inputTokens: { cacheRead: 0, cacheWrite: 0, noCache: 20, total: 20 },
          outputTokens: { reasoning: 0, text: 10, total: 10 },
        },
        warnings: [],
      }),
  });
