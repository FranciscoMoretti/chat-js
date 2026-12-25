import { defineGatewayItem } from "../../../authoring";

export default defineGatewayItem({
  id: "vercel",
  title: "Vercel AI Gateway",
  dependencies: ["@ai-sdk/gateway@4.0.145", "@vercel/oidc@3.2.0", "zod"],
  icon: "setup/vercel",
  capabilities: {
    image: true,
    video: true,
  },
  defaults: {
    curatedDefaults: [
      "openai/gpt-5-nano",
      "openai/gpt-5-mini",
      "openai/gpt-5.2",
      "google/gemini-2.5-flash-lite",
      "google/gemini-3-flash",
      "google/gemini-3.1-pro-preview",
      "anthropic/claude-sonnet-4.5",
      "anthropic/claude-opus-4.5",
    ],
    disabledModels: [],
    providerOrder: ["openai", "google", "anthropic"],
    roles: {
      guest: "openai/gpt-5-nano",
      fast: "google/gemini-2.5-flash-lite",
      balanced: "openai/gpt-5-mini",
      smart: "google/gemini-3-flash",
      image: "google/gemini-3-pro-image",
      video: "xai/grok-imagine-video",
    },
    workflows: {
      chat: "openai/gpt-5-mini",
      chatImageCompatible: "openai/gpt-4o-mini",
      pdf: "openai/gpt-5-mini",
      title: "openai/gpt-5-nano",
    },
  },
  envRequirements: [
    {
      options: [["AI_GATEWAY_API_KEY"], ["VERCEL_OIDC_TOKEN"]],
    },
  ],
});
