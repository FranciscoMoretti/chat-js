import { z } from "zod";
import { billing } from "@/integrations/billing";
import { eveModelLedger } from "../../db/eve-model-ledger";
import {
  getDeletingEveConversationForSession,
  ownsEveSession,
} from "../../db/eve-session-binding";
import { getEveSubagent, registerEveSubagent } from "../../db/eve-subagents";
import { ingestToolUsage } from "../usage";

const identifier = z.string().regex(/^\S+$/u);
const owner = { ownerId: identifier, sessionId: identifier };
const modelEvent = z.templateLiteral(["eve-model:", z.uuid()]);
const attempt = z.strictObject({
  ...owner,
  eventId: z.string().refine((value) => modelEvent.safeParse(value).success),
  turnId: identifier.optional(),
  modelId: z.string().min(1),
  provider: z.string().min(1),
});
const response = z.strictObject({
  id: z.string().optional(),
  modelId: z.string().optional(),
  timestamp: z
    .union([z.date(), z.iso.datetime().transform((value) => new Date(value))])
    .optional(),
});
const count = z.number().nonnegative().optional();
const inputTokens = z.strictObject({
  total: count,
  cacheRead: count,
  cacheWrite: count,
  noCache: count,
});
const outputTokens = z.strictObject({
  total: count,
  reasoning: count,
  text: count,
});
const request = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("child"),
    ...owner,
    parentSessionId: identifier,
    parentTurnId: identifier,
  }),
  z.strictObject({
    action: z.literal("tool"),
    ...owner,
    child: z.boolean(),
    turnId: identifier.optional(),
    callId: identifier,
    costUsd: z.number().nonnegative().optional(),
  }),
  z.strictObject({ action: z.enum(["authorize", "begin"]), attempt }),
  z.strictObject({ action: z.literal("observe"), attempt, response }),
  z.strictObject({
    action: z.literal("finish"),
    attempt,
    response: response.optional(),
    inputTokens,
    outputTokens,
    costUsd: z.number().nonnegative().optional(),
    generationId: z.string().optional(),
  }),
]);

export type BillingRequest = z.input<typeof request>;

const ingestWorkerTool = async (
  command: Readonly<Extract<BillingRequest, { action: "tool" }>>
): Promise<void> => {
  if (billing.debit === undefined) {
    return;
  }
  const { ownerId, sessionId, callId, costUsd } = command;
  const binding = command.child
    ? await getEveSubagent(ownerId, sessionId)
    : null;
  if (command.child) {
    if (
      typeof binding?.rootSessionId !== "string" ||
      binding.rootSessionId === ""
    ) {
      throw new Error("Child usage requires a native owner binding.");
    }
  } else if (
    !(await ownsEveSession(ownerId, sessionId)) &&
    !(await getDeletingEveConversationForSession(ownerId, sessionId))
  ) {
    throw new Error("Tool usage requires an owned conversation.");
  }
  await ingestToolUsage(
    ownerId,
    binding?.rootSessionId ?? sessionId,
    sessionId,
    { callId, costUsd, turnId: binding?.rootTurnId ?? command.turnId }
  );
};

// Chat re-derives the payer from its live bindings or durable attempt. The
// worker cannot select a different root, provide a balance or request a debit.
export const chatBilling = async (
  input: unknown,
  signal?: AbortSignal
): Promise<boolean> => {
  const command = request.parse(input);
  signal?.throwIfAborted();
  switch (command.action) {
    case "child": {
      await registerEveSubagent(
        command.ownerId,
        command.parentSessionId,
        command.sessionId,
        command.parentTurnId
      );
      break;
    }
    case "tool": {
      await ingestWorkerTool(command);
      break;
    }
    case "authorize":
    case "begin": {
      if (billing.debit === undefined) {
        throw new Error("Chat account metering unavailable.");
      }
      await eveModelLedger[command.action](command.attempt);
      break;
    }
    case "observe": {
      await eveModelLedger.observe?.(command.attempt, command.response);
      break;
    }
    case "finish": {
      const {
        inputTokens: inputs,
        outputTokens: outputs,
        costUsd,
        generationId,
      } = command;
      await eveModelLedger.finish(command.attempt, {
        response: command.response,
        providerMetadata: { gateway: { cost: costUsd, generationId } },
        usage: {
          inputTokens: {
            total: inputs.total,
            cacheRead: inputs.cacheRead,
            cacheWrite: inputs.cacheWrite,
            noCache: inputs.noCache,
          },
          outputTokens: {
            total: outputs.total,
            reasoning: outputs.reasoning,
            text: outputs.text,
          },
        },
      });
      break;
    }
    default: {
      throw new Error("Unsupported billing operation.");
    }
  }
  return true;
};
