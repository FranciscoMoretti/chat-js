import React from "react";
import type { JSX as ReactJSX } from "react";

import { MessageScrollerItem } from "@/components/ui/message-scroller";
import { ThinkingMessage } from "@/components/thinking-message";
import type { ReadonlyEveMessage } from "@/lib/eve/readonly-message-types";

// EVE can open an assistant message before the first visible part arrives.
// Only the loading indicator should occupy that reply's slot.
const emptyAssistant = (message: ReadonlyEveMessage | undefined) =>
  message?.role === "assistant" &&
  message.parts.every((part) => part.type === "text" && !part.text.trim());

export const visibleTranscript = (
  messages: readonly ReadonlyEveMessage[],
  status: string
): readonly ReadonlyEveMessage[] => {
  if (
    (status === "submitted" || status === "streaming") &&
    emptyAssistant(messages.at(-1))
  ) {
    return messages.slice(0, -1);
  }
  return messages;
};

export const EveThinkingMessage = ({
  status,
  messages,
}: {
  readonly status: string;
  readonly messages: readonly ReadonlyEveMessage[];
}): ReactJSX.Element | null => {
  const latest = messages.at(-1);
  if (
    status === "submitted" ||
    (status === "streaming" &&
      (latest?.role !== "assistant" || emptyAssistant(latest)))
  ) {
    return (
      <MessageScrollerItem
        messageId="thinking"
        className="[content-visibility:visible]"
      >
        <ThinkingMessage />
      </MessageScrollerItem>
    );
  }
  return null;
};
