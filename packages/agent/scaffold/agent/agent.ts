import { defineAgent } from "eve";

import { agentOptions } from "../agent-options";

const defaults = { model: "openai/gpt-5-mini" };

export default defineAgent({
  ...defaults,
  ...agentOptions,
});
