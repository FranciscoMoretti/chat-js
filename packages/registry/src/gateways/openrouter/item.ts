import { defineGatewayItem } from "../../../authoring";

export default defineGatewayItem({
  id: "openrouter",
  title: "OpenRouter",
  dependencies: ["@openrouter/ai-sdk-provider@3.0.0", "zod"],
  icon: "setup/openrouter",
  capabilities: {
    image: false,
    video: false,
  },
  defaults: {
    curatedDefaults: [
      "openai/gpt-5-nano",
      "openai/gpt-5-mini",
      "openai/gpt-5.2",
      "openai/gpt-5.2-chat",
      "google/gemini-2.5-flash-lite",
      "google/gemini-3-flash",
      "google/gemini-3-pro-preview",
      "anthropic/claude-sonnet-4.5",
      "anthropic/claude-opus-4.5",
      "xai/grok-4",
    ],
    disabledModels: [],
    providerOrder: ["openai", "google", "anthropic"],
    roles: {
      guest: "openai/gpt-5-nano",
      fast: "google/gemini-2.5-flash-lite",
      balanced: "openai/gpt-5-mini",
      smart: "google/gemini-3-flash",
    },
    workflows: {
      chat: "openai/gpt-5-mini",
      chatImageCompatible: "openai/gpt-5.4-mini",
      pdf: "openai/gpt-5-mini",
      title: "openai/gpt-5-nano",
    },
  },
  envRequirements: [
    {
      options: [["OPENROUTER_API_KEY"]],
    },
  ],
});
