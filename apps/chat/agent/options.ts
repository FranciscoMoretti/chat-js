import type { defineAgent } from "eve";

export const agentOptions = {
  model: "google/gemini-2.5-flash-lite",
} satisfies Partial<Parameters<typeof defineAgent>[0]>;
