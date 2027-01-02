import type {
  ConversationState,
  EveMessage,
  SessionStreamEvent,
} from "eve/client";
import type { ReadonlyEveMessage } from "./readonly-message-types";
import type { UiToolName } from "@/lib/ai/types";
import { eveToolMetadata } from "./message-tool-selection";

export interface EveMessageDisplayReceipt {
  readonly selectedTool: UiToolName | null;
  readonly kind: "send";
  readonly deliveryId: string;
  readonly history?: readonly {
    readonly role: "user" | "assistant";
    readonly selectedTool?: UiToolName | null;
    readonly modelId?: string;
  }[];
}

/** Only directly returned delivery IDs authorize a selected-tool badge. */
export const projectEveMessageDisplay = <
  Data extends Pick<ConversationState, "messages">,
>(
  data: Data,
  events: readonly SessionStreamEvent[],
  receipts: readonly EveMessageDisplayReceipt[]
): Omit<Data, "messages"> & { messages: readonly ReadonlyEveMessage[] } => {
  const byDelivery = new Map<string, EveMessageDisplayReceipt[]>();
  for (const receipt of receipts) {
    const matches = byDelivery.get(receipt.deliveryId);
    if (matches) {
      matches.push(receipt);
    } else {
      byDelivery.set(receipt.deliveryId, [receipt]);
    }
  }
  const consumed = new Map<string, number>();
  const histories = new Map<
    string,
    Extract<
      SessionStreamEvent,
      { type: "delivery.consumed" }
    >["data"]["history"]
  >();
  for (const event of events) {
    if (event.type !== "delivery.consumed") {
      continue;
    }
    const { deliveryId, history } = event.data;
    consumed.set(deliveryId, (consumed.get(deliveryId) ?? 0) + 1);
    histories.set(deliveryId, history);
  }
  const inherited = new Map<
    string,
    NonNullable<EveMessageDisplayReceipt["history"]>[number]
  >();
  const byMessage = new Map<string, EveMessageDisplayReceipt>();
  for (const [deliveryId, matches] of byDelivery) {
    if (matches.length === 1 && consumed.get(deliveryId) === 1) {
      byMessage.set(`${deliveryId}:user`, matches[0]);
      for (const [index, entry] of (
        histories.get(deliveryId) ?? []
      ).entries()) {
        const display = matches[0].history?.[Number(entry.id)];
        if (display !== undefined) {
          inherited.set(`${deliveryId}:imported:${index}`, display);
        }
      }
    }
  }
  if (byMessage.size === 0) {
    return data;
  }
  return {
    ...data,
    messages: data.messages.map((message) => {
      const receipt =
        message.role === "user" && !message.metadata?.optimistic
          ? byMessage.get(message.id)
          : undefined;
      const display = message.metadata?.imported
        ? inherited.get(message.id)
        : undefined;
      if (display?.role === message.role) {
        return {
          ...message,
          metadata: {
            ...message.metadata,
            ...(display.modelId === undefined
              ? {}
              : { modelId: display.modelId }),
            ...(display.selectedTool === undefined
              ? {}
              : { custom: eveToolMetadata(display.selectedTool) }),
          },
        };
      }
      return receipt
        ? {
            ...message,
            metadata: {
              ...message.metadata,
              custom: eveToolMetadata(receipt.selectedTool),
            },
          }
        : message;
    }),
  };
};

// Keep the hook's ordering, optimistic messages and live answers. The event
// projection can already contain a delivery the hook is holding for a receipt.
// Only borrow durable IDs for consumed user messages, in delivery order per turn.
export const withDeliveryIds = (
  live: readonly EveMessage[],
  confirmed: readonly EveMessage[]
): readonly EveMessage[] => {
  const byTurn = new Map<string, string[]>();
  for (const message of confirmed) {
    const turn = message.metadata?.turnId;
    if (message.role === "user" && turn !== undefined) {
      const ids = byTurn.get(turn) ?? [];
      ids.push(message.id);
      byTurn.set(turn, ids);
    }
  }
  return live.map((message) => {
    const turn = message.metadata?.turnId;
    if (
      message.role !== "user" ||
      turn === undefined ||
      message.metadata?.optimistic
    ) {
      return message;
    }
    const id = byTurn.get(turn)?.shift();
    return id === undefined || id === message.id ? message : { ...message, id };
  });
};
