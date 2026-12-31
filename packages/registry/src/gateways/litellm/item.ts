import { defineGatewayItem } from "../../../authoring";

export default defineGatewayItem({
  id: "litellm",
  title: "LiteLLM",
  dependencies: ["@ai-sdk/openai-compatible@3.0.112"],
  icon: "route",
  capabilities: {
    image: true,
    video: false,
  },
  defaults: {
    curatedDefaults: [
      "openai/gpt-5.4-mini",
      "openai/gpt-5.4",
      "openai/gpt-5-mini",
      "openai/gpt-5-nano",
    ],
    disabledModels: [],
    providerOrder: ["openai"],
    roles: {
      guest: "openai/gpt-5-nano",
      fast: "openai/gpt-5.4-mini",
      balanced: "openai/gpt-5.4-mini",
      smart: "openai/gpt-5.4",
    },
    workflows: {
      chat: "openai/gpt-5.4-mini",
      chatImageCompatible: "openai/gpt-5.4-mini",
      pdf: "openai/gpt-5.4-mini",
      title: "openai/gpt-5.4-mini",
    },
  },
  envRequirements: [
    {
      options: [["LITELLM_BASE_URL"]],
    },
  ],
  optionalEnv: ["LITELLM_API_KEY"],
});
