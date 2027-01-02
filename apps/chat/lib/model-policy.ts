import { defineModelPolicy } from "@/lib/ai/model-policy";

export const modelPolicy = defineModelPolicy({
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
});
