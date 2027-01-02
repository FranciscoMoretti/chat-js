import { agentOptions } from "../agent/options";
import { gatewayModelDefaults } from "@/chatjs/providers/gateway-defaults";
import type { EveResponseGroupResult } from "@/chatjs/plugins/parallel-responses/response-group-contracts";

const ownerId = "comparison-fixture-owner";

const firstModel = agentOptions.model;

const secondModel =
  gatewayModelDefaults.curatedDefaults.find((model) => model !== firstModel) ??
  gatewayModelDefaults.defaultModel;

const groupId = "00000000-0000-4000-8000-000000000090";

const firstConversation = "00000000-0000-4000-8000-000000000091";

const secondConversation = "00000000-0000-4000-8000-000000000092";

const partialGroup: EveResponseGroupResult = {
  candidates: [
    {
      operationId: "00000000-0000-4000-8000-000000000093",
      modelId: firstModel,
      state: "bound",
      branchId: firstConversation,
      sessionId: "first-native",
    },
    {
      operationId: "00000000-0000-4000-8000-000000000094",
      modelId: secondModel,
      state: "unresolved",
    },
  ],
  id: groupId,
};

const completeGroup: EveResponseGroupResult = {
  ...partialGroup,
  candidates: [
    partialGroup.candidates[0],
    {
      branchId: secondConversation,
      modelId: secondModel,
      operationId: partialGroup.candidates[1].operationId,
      sessionId: "second-native",
      state: "bound",
    },
  ],
};
export {
  completeGroup,
  firstConversation,
  firstModel,
  groupId,
  ownerId,
  partialGroup,
  secondConversation,
  secondModel,
};
