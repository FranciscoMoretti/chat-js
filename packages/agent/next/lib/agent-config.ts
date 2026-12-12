import { applyDefaults } from "./ai-config";
import userConfig, { agentOptions } from "@/agent.config";

export const agentConfig = applyDefaults(userConfig).ai;
export const agentModel =
  "model" in agentOptions && typeof agentOptions.model === "string"
    ? agentOptions.model
    : agentConfig.workflows.chat;
