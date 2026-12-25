import { defineGatewayItem } from "../../../authoring";

export default defineGatewayItem({
  id: "openai",
  title: "OpenAI",
  dependencies: ["@ai-sdk/openai@4.0.117", "zod"],
  icon: "setup/openai",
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
      chatImageCompatible: "gpt-4o-mini",
      pdf: "gpt-5-mini",
      title: "gpt-5-nano",
    },
  },
  envRequirements: [
    {
      options: [["OPENAI_API_KEY"]],
    },
  ],
});
