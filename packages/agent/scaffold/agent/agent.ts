import { defineAgent } from "eve";
import { projectAgent } from "../lib/eve/project-agent";
import { agentOptions } from "../agent.config";

export default defineAgent(projectAgent(agentOptions));
