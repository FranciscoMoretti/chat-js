import { defineGatewayItem } from "../../../authoring";

export default defineGatewayItem({
  id: "openai",
  title: "OpenAI",
  dependencies: ["@ai-sdk/openai@4.0.145", "zod"],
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
      light: "gpt-5-nano",
      image: "gpt-image-1",
    },
    defaultModel: "gpt-5-mini",
  },
  envRequirements: [
    {
      options: [["OPENAI_API_KEY"]],
    },
  ],
});
