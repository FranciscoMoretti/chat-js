import { defineConfig } from "./lib/config-schema";

export default defineConfig({
  ai: {
    disabledModels: [],
    gateway: "vercel",
    providerOrder: [
      "openai",
      "anthropic",
      "google",
      "xai",
      "meta",
      "mistral",
      "deepseek",
      "perplexity",
      "cohere",
      "alibaba",
      "amazon",
      "inception",
      "moonshot",
      "morph",
      "zai",
    ],
    tools: {
      image: {
        default: "google/gemini-3-pro-image",
      },
    },
    workflows: {
      chatImageCompatible: "openai/gpt-4o-mini",
    },
  },
});

export const agentOptions = {
  reasoning: "provider-default",
  defaultTools: true,
} as const;
