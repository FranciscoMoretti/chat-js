import { defineGatewayItem } from "../../../authoring";

export default defineGatewayItem({
  id: "openai-compatible",
  title: "OpenAI Compatible",
  dependencies: ["@ai-sdk/openai-compatible@3.0.112", "zod"],
  icon: "plug",
  capabilities: {
    image: true,
    video: false,
  },
  defaults: {
    curatedDefaults: [
      "gpt-5-nano",
      "gpt-5-mini",
      "gpt-5.2",
      "gpt-5.2-chat-latest",
    ],
    disabledModels: [],
    providerOrder: ["openai"],
    roles: {
      guest: "gpt-5-nano",
      fast: "gpt-5-nano",
      balanced: "gpt-5-mini",
      smart: "gpt-5-mini",
      image: "gpt-image-1",
    },
    workflows: {
      chat: "gpt-5-mini",
      chatImageCompatible: "gpt-5.4-mini",
      pdf: "gpt-5-mini",
      title: "gpt-5-nano",
    },
  },
  envRequirements: [
    {
      options: [["OPENAI_COMPATIBLE_BASE_URL"]],
    },
  ],
  optionalEnv: ["OPENAI_COMPATIBLE_API_KEY"],
});
