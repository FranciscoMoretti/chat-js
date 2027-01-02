import type { defineAgent } from "eve";

export const agentOptions = {
  model: "anthropic/claude-opus-5.5",
} satisfies Partial<Parameters<typeof defineAgent>[0]>;
