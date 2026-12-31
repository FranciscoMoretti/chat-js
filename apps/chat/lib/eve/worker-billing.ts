import type { SessionEvent } from "eve/client";
import type { HookContext } from "eve/hooks";
import { callChatApp } from "./call-chat-app";
import type { BillingRequest } from "./operations/billing";
import type { ModelLedger } from "./model-ledger";
import { modelReceiptCost } from "./model-ledger";
import { readToolReceipt } from "./tool-receipt";

const write = async (request: BillingRequest): Promise<void> => {
  if ((await callChatApp("billing", request)) !== true) {
    throw new Error("Chat billing operation rejected.");
  }
};

// Explicitly project evidence. AI SDK receipts can also contain generated
// text, raw responses, headers and unrelated provider metadata.
export const workerLedger: ModelLedger = {
  async authorize(attempt) {
    await write({ action: "authorize", attempt });
  },
  async begin(attempt) {
    await write({ action: "begin", attempt });
  },
  async observe(attempt, response) {
    await write({ action: "observe", attempt, response });
  },
  async finish(attempt, receipt) {
    const generationId = receipt.providerMetadata?.gateway?.generationId;
    await write({
      action: "finish",
      attempt,
      response: receipt.response,
      inputTokens: receipt.usage.inputTokens,
      outputTokens: receipt.usage.outputTokens,
      costUsd: modelReceiptCost(receipt),
      generationId: typeof generationId === "string" ? generationId : undefined,
    });
  },
};

export const registerWorkerChild = async (
  ownerId: string,
  parentSessionId: string,
  sessionId: string,
  parentTurnId: string
) => {
  await write({
    action: "child",
    ownerId,
    parentSessionId,
    sessionId,
    parentTurnId,
  });
};

export const ingestSessionUsage = async (
  ownerId: string,
  session: Pick<HookContext["session"], "id" | "parent">,
  event: SessionEvent
) => {
  const { parent, id } = session;
  if (parent && event.type === "session.started") {
    await registerWorkerChild(ownerId, parent.sessionId, id, parent.turn.id);
  } else if (
    !parent &&
    event.type === "child.opened" &&
    event.scope?.turnId !== undefined &&
    event.data.stream ===
      `/eve/v1/session/${encodeURIComponent(event.data.sessionId)}/stream`
  ) {
    await registerWorkerChild(
      ownerId,
      id,
      event.data.sessionId,
      event.scope.turnId
    );
  } else if (event.type === "call.settled") {
    const receipt = readToolReceipt(event);
    if (receipt) {
      await write({
        action: "tool",
        ownerId,
        sessionId: id,
        child: Boolean(parent),
        ...receipt,
      });
    }
  }
};
