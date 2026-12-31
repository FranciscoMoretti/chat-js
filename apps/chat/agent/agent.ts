import { bindSessionPolicy } from "../lib/eve/session-policy";
import { defineAgent } from "eve";
import { agentOptions } from "../agent.config";
import { projectAgent } from "../lib/eve/project-agent";
import { allowSessionTool } from "./lib/chat/session-profile";
import { chatModel } from "./lib/chat/model";
import { agentModel } from "../lib/agent-config";
import { configureWorkflowEnvironment } from "../lib/eve/environment";
import { resolveWorkflowWorld } from "../lib/eve/world-config";

configureWorkflowEnvironment(process.env);

export default defineAgent(
  projectAgent(
    bindSessionPolicy(agentOptions, {
      allowTool: allowSessionTool,
      model: async (ctx) => (await chatModel(ctx, agentModel)) ?? agentModel,
    }),
    { workflow: { world: resolveWorkflowWorld() } }
  )
);
