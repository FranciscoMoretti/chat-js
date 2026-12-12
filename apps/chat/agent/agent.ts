import { defineAgent } from "eve";
import { agentOptions } from "../agent.config";
import { projectAgent } from "../lib/eve/project-agent";
import { applicationModel } from "../lib/eve/application-model";
import { agentModel } from "../lib/agent-config";
import { configureWorkflowEnvironment } from "../lib/eve/environment";
import { resolveWorkflowWorld } from "../lib/eve/world-config";

configureWorkflowEnvironment(process.env);

export default defineAgent(
  projectAgent(
    { ...agentOptions, model: applicationModel(agentModel) },
    { workflow: { world: resolveWorkflowWorld() } }
  )
);
