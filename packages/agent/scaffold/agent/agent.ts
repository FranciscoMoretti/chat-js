import { defineAgent } from "eve";

import { agentOptions } from "../agent-options";

export default defineAgent({
  model: "openai/gpt-5-mini",
  defaultTools: false,
  ...agentOptions,
});
