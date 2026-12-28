import { resolveConfiguredModel } from "../lib/eve/resolve-model";
import {
  nativeProfile,
  nativeApprovalProfile,
  isNativeSettlement,
} from "./lib/native-profile";
import type { ApprovalPolicy } from "eve/tools/approval";
import { privateDestination } from "./lib/board";
import { defineAgent } from "eve";
import { defineDynamic } from "eve/models";
import { projectAgent } from "../lib/eve/project-agent";
import { agentOptions } from "../agent.config";

const configuredOptions: typeof agentOptions & { approval?: ApprovalPolicy } =
  agentOptions;
const configuredApproval = configuredOptions.approval;

export default defineAgent(
  projectAgent(
    {
      ...agentOptions,
      approval: async (ctx) => {
        const auth = ctx.session.auth.current;
        if (
          auth?.authenticator === "board-watcher" &&
          auth.attributes.chatjsAgentId !== undefined
        ) {
          const profile = nativeApprovalProfile(auth);
          const { nativeAgentGrant } =
            await import("../lib/workspace/native-agent-grants");
          if (
            profile === null ||
            !isNativeSettlement(ctx.toolName) ||
            !(await nativeAgentGrant(profile))
          ) {
            return "denied";
          }
        }
        return await configuredApproval?.(ctx);
      },
      model: defineDynamic(async (ctx) => {
        const modelId =
          (process.env.AGENT_MODEL?.trim() ?? "") || agentOptions.model;
        const profile = nativeProfile(ctx);
        if (profile !== null) {
          const { nativeModel } = await import("./lib/native-model");
          const model = await nativeModel(profile, modelId);
          return { ...model, reasoning: agentOptions.reasoning };
        }
        const destination = privateDestination(ctx.session);
        if (destination) {
          const { workspaceModel } = await import("./lib/private-model");
          return await workspaceModel(destination, modelId);
        }
        const resolved = await resolveConfiguredModel(modelId, {
          override: process.env.AGENT_MODEL_CONTEXT_WINDOW_TOKENS,
          fallback: 16_384,
        });
        return { ...resolved, reasoning: agentOptions.reasoning };
      }),
    },
    { unattended: true }
  )
);
