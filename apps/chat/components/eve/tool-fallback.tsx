"use client";
import type React from "react";
import type { ReadonlyEveMessagePart } from "@/lib/eve/readonly-message-types";
import { eveToolUIState } from "@/lib/eve/tool-ui-state";
import { ToolInput, ToolOutput } from "@/components/part/tool-data";
import { ToolActivity } from "@/components/part/tool-activity";
import { useToolResults } from "@/chatjs/core/ui/slots";
import { CodeSnippet } from "@/components/code-snippet";
import { bashResultSchema } from "@/lib/eve/bash-result";
import { BashOutput } from "./bash-output";

const toolStatus = (
  part: Extract<ReadonlyEveMessagePart, { type: "tool" }>
): string => {
  if (part.state === "approval" || part.state === "blocked") {
    return "Waiting for input.";
  }
  if (part.state === "rejected") {
    return "Request declined.";
  }
  if (part.state === "cancelled") {
    return "Tool stopped.";
  }
  if (part.state === "failed") {
    return part.error?.message ?? "Tool failed";
  }
  if (part.state === "completed") {
    return "Tool completed.";
  }
  return "Working…";
};

// Saved tool envelopes can outlive their renderer. Only their public output belongs in the transcript.
const publicOutput = (value: unknown): unknown => {
  if (value !== null && typeof value === "object" && "modelOutput" in value) {
    return "output" in value ? value.output : undefined;
  }
  return value;
};

export const ToolFallback = ({
  part,
  compact,
}: {
  readonly part: Extract<ReadonlyEveMessagePart, { type: "tool" }>;
  readonly compact: boolean;
}): React.JSX.Element => {
  const results = useToolResults();
  let content: React.ReactNode = (
    <p className="text-muted-foreground text-sm">{toolStatus(part)}</p>
  );
  if (part.state === "failed") {
    content = <ToolOutput errorText={part.error?.message ?? "Tool failed"} />;
  } else if (part.state === "completed" && part.output !== undefined) {
    for (const present of results) {
      const view = present(part.name, part.output);
      if (view) {
        return (
          <ToolActivity
            title={view.title}
            state={eveToolUIState(part.state)}
            defaultOpen={false}
          >
            <ToolInput input={part.input} />
            <ToolOutput output={view.output} />
          </ToolActivity>
        );
      }
    }
    const bash =
      part.name === "bash"
        ? bashResultSchema.safeParse(part.output)
        : undefined;
    content =
      bash?.success === true ? (
        <BashOutput output={bash.data} />
      ) : (
        <ToolOutput output={publicOutput(part.output)} />
      );
  }
  return (
    <ToolActivity
      title={part.name}
      state={eveToolUIState(part.state)}
      defaultOpen={!compact}
    >
      {part.name === "bash" &&
      typeof part.input === "object" &&
      part.input !== null &&
      "command" in part.input &&
      typeof part.input.command === "string" ? (
        <CodeSnippet code={part.input.command} language="bash" />
      ) : (
        <ToolInput
          input={part.state === "streaming" ? part.inputText : part.input}
        />
      )}
      {content}
    </ToolActivity>
  );
};
