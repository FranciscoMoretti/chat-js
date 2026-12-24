import { defineGatewayItem } from "../../../authoring";

export default defineGatewayItem({
  id: "litellm",
  title: "LiteLLM",
  dependencies: ["@ai-sdk/openai-compatible@3.0.92"],
  icon: "route",
  capabilities: {
    image: true,
    video: false,
  },
  defaults: {
    curatedDefaults: [
      "openai/gpt-4o-mini",
      "openai/gpt-4o",
      "openai/gpt-5-mini",
      "openai/gpt-5-nano",
    ],
    disabledModels: [],
    providerOrder: ["openai"],
    roles: {
      guest: "openai/gpt-5-nano",
      fast: "openai/gpt-4o-mini",
      balanced: "openai/gpt-4o-mini",
      smart: "openai/gpt-4o",
    },
    workflows: {
      chat: "openai/gpt-4o-mini",
      chatImageCompatible: "openai/gpt-4o-mini",
      pdf: "openai/gpt-4o-mini",
      title: "openai/gpt-4o-mini",
    },
  },
  envRequirements: [
    {
      options: [["LITELLM_BASE_URL"]],
    },
  ],
  optionalEnv: ["LITELLM_API_KEY"],
});
