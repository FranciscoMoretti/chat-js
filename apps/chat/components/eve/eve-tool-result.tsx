"use client";

import { eveToolUIState } from "@/lib/eve/tool-ui-state";
import { createElement } from "react";

import { getEveInstalledToolRenderer } from "@/lib/ai/tool-renderer-registry";
import type { ReadonlyEveMessagePart } from "@/lib/eve/readonly-message-types";
import { toolOutputSchema } from "@/lib/eve/tool-result";

export const EveToolResult = ({
  part,
  messageId,
  isReadonly,
}: {
  readonly part: Extract<ReadonlyEveMessagePart, { readonly type: "tool" }>;
  readonly messageId: string;
  readonly isReadonly: boolean;
}) => {
  if (part.state === "rejected") {
    return createElement("p", null, "Request declined.");
  }
  const Renderer = getEveInstalledToolRenderer(`tool-${part.name}`);
  if (!Renderer) {
    return null;
  }
  const presentation = {
    ...part,
    toolCallId: part.callId,
    toolName: part.name,
    state: eveToolUIState(part.state),
    errorText:
      part.state === "cancelled" ? "Tool stopped." : part.error?.message,
  };
  const platformOutput =
    part.state === "completed" || part.state === "running"
      ? toolOutputSchema.safeParse(part.output)
      : null;
  if (
    part.state === "completed" &&
    platformOutput?.success === true &&
    platformOutput.data.status === "error"
  ) {
    return createElement(Renderer, {
      isReadonly,
      messageId,
      tool: {
        ...presentation,
        errorText: platformOutput.data.error,
        state: "output-error",
        updates: platformOutput.data.updates,
      },
    });
  }
  const preliminary =
    Renderer.acceptsPreliminaryOutput === true &&
    part.state === "running" &&
    part.output !== undefined &&
    part.output !== null &&
    !(
      platformOutput?.success === true && platformOutput.data.status === "error"
    );
  const tool =
    platformOutput?.success === true
      ? {
          ...presentation,
          output: platformOutput.data.output,
          updates: platformOutput.data.updates,
        }
      : presentation;
  return createElement(Renderer, {
    isReadonly,
    messageId,
    tool: preliminary
      ? { ...tool, state: "output-available", preliminary }
      : tool,
  });
};
