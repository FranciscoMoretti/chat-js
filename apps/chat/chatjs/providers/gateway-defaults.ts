import type { GatewayModelDefaults } from "@/chatjs/core/gateway/defaults";
import type { Gateway } from "@/chatjs/providers/gateway";

const gatewayType = "vercel" satisfies InstanceType<typeof Gateway>["type"];
const gatewayModelDefaults = {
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
  defaultModel: "openai/gpt-5-mini",
  disabledModels: [],
  providerOrder: ["openai", "google", "anthropic"],
  roles: {
    guest: "openai/gpt-5-nano",
    image: "google/gemini-3-pro-image",
    light: "google/gemini-2.5-flash-lite",
    video: "xai/grok-imagine-video",
  },
} satisfies GatewayModelDefaults<InstanceType<typeof Gateway>>;
const gatewayCapabilities = { image: true, video: true };
const gatewayEnvRequirements = [
  { options: [["AI_GATEWAY_API_KEY"], ["VERCEL_OIDC_TOKEN"]] },
];
const gatewayEnvVariables = ["AI_GATEWAY_API_KEY", "VERCEL_OIDC_TOKEN"];
export {
  gatewayType,
  gatewayModelDefaults,
  gatewayCapabilities,
  gatewayEnvRequirements,
  gatewayEnvVariables,
};
