import { bindSessionPolicy } from "../lib/eve/session-policy";
import { defineAgent } from "eve";
import { agentOptions } from "./options";
import { projectAgent } from "../lib/eve/project-agent";
import { allowSessionTool } from "./lib/chat/session-profile";
import { chatModel } from "./lib/chat/model";

import { configureWorkflowEnvironment } from "../lib/eve/environment";
import { resolveWorkflowWorld } from "../lib/eve/world-config";

configureWorkflowEnvironment(process.env);
const agentModel = agentOptions.model;

export default defineAgent(
  projectAgent(
    bindSessionPolicy(agentOptions, {
      allowTool: allowSessionTool,
      model: async (ctx) => (await chatModel(ctx, agentModel)) ?? agentModel,
    }),
    { workflow: { world: resolveWorkflowWorld() } }
  )
);
