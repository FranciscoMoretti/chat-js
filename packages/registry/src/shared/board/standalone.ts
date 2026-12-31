import { gateway } from "ai";
import type { LanguageModelV4 } from "@ai-sdk/provider";
import { bindSessionPolicy } from "../session/session-policy";
import type { AgentDefinition, DynamicModelContext } from "eve";

import { authenticator, deliveryThread } from "./connection";
import { boardParticipation, connectedChannel } from "./participation";

const owns = ({ auth }: DynamicModelContext["session"]) =>
  auth.current?.authenticator === authenticator ||
  auth.initiator?.authenticator === authenticator;

// Compose at the EVE root. The channel refuses to mount if either policy
// has been replaced, even if its route file was left behind.
export const withBoardThreads = (
  options: Omit<AgentDefinition, "model"> & { model: string | LanguageModelV4 },
  shared?: Parameters<typeof boardParticipation>[0]
) => {
  const board = boardParticipation(shared);
  const {
    model: original,
    modelContextWindowTokens,
    modelOptions,
    ...rest
  } = options;
  const agent = bindSessionPolicy(rest, {
    model: (context: DynamicModelContext) => {
      if (!owns(context.session)) {
        return { model: original, modelContextWindowTokens, modelOptions };
      }
      return {
        model: board.restrictModel(
          context,
          typeof original === "string" ? gateway(original) : original
        ),
        modelContextWindowTokens,
      };
    },
    allowTool(context) {
      if (!owns(context.session)) {
        return true;
      }
      deliveryThread(context.session);
      return board.toolNames.has(context.toolName);
    },
  });
  return {
    agent,
    channel(root: AgentDefinition) {
      if (root.model !== agent.model || root.approval !== agent.approval) {
        throw new Error(
          "Bind Board to the root EVE agent before mounting its channel."
        );
      }
      return connectedChannel();
    },
  };
};
