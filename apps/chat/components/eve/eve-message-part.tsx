"use client";

import React from "react";
import { Response } from "@/components/ai-elements/response";
import { ReasoningPart } from "@/components/part/message-reasoning";
import { getEveInstalledToolRenderer } from "@/lib/ai/tool-renderer-registry";
import type { ReadonlyEveMessagePart } from "@/lib/eve/readonly-message-types";
import { EveAttachment } from "./eve-attachment";
import { ToolFallback } from "./tool-fallback";
import { EveToolResult } from "./eve-tool-result";

export const hasStructuredToolRenderer = (
  part: Extract<ReadonlyEveMessagePart, { type: "tool" }>
): boolean =>
  !(part.state === "completed" && typeof part.output === "string") &&
  getEveInstalledToolRenderer(`tool-${part.name}`) !== undefined;

export const EveMessagePart = ({
  messageId,
  isReadonly,
  part,
  compact = false,
}: {
  readonly messageId: string;
  readonly isReadonly: boolean;
  readonly part: Exclude<ReadonlyEveMessagePart, { type: "interaction" }>;
  readonly compact?: boolean;
}): React.JSX.Element | null => {
  // Custom EVE data is application state, not a tool result or message text.
  if (part.type === "data") {
    return null;
  }
  if (part.type === "text") {
    return <Response>{part.text}</Response>;
  }
  if (part.type === "file") {
    return <EveAttachment part={part} />;
  }
  if (part.type === "reasoning") {
    return (
      <ReasoningPart
        content={part.text}
        isLoading={part.state === "streaming"}
      />
    );
  }
  if (part.state === "approval" || part.state === "blocked") {
    return <ToolFallback part={part} compact={compact} />;
  }
  if (hasStructuredToolRenderer(part)) {
    return (
      <EveToolResult
        isReadonly={isReadonly}
        messageId={messageId}
        part={part}
      />
    );
  }

  return <ToolFallback part={part} compact={compact} />;
};
