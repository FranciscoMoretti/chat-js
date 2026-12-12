import { defineConfig } from "./lib/config-schema";

export default defineConfig({});

export const agentOptions = {
  model: "anthropic/claude-opus-5.5",
  limits: {},
  reasoning: "provider-default",
  defaultTools: true,
} as const;
