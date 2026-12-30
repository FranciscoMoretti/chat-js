import { defineDynamic } from "eve/models";
import { defineAgent } from "eve";
import { agentOptions } from "../agent.config";
import { projectAgent } from "../lib/eve/project-agent";
import { chatModel } from "./lib/chat/model";
import { agentModel } from "../lib/agent-config";
import { configureWorkflowEnvironment } from "../lib/eve/environment";
import { resolveWorkflowWorld } from "../lib/eve/world-config";

configureWorkflowEnvironment(process.env);

export default defineAgent(
  projectAgent(
    {
      ...agentOptions,
      model: defineDynamic(
        async (ctx) => (await chatModel(ctx, agentModel)) ?? agentModel
      ),
    },
    { workflow: { world: resolveWorkflowWorld() } }
  )
);
