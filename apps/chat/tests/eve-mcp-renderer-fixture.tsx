import type { EveMessagePart } from "eve/client";
import React from "react";
import { createRoot } from "react-dom/client";

import { Plugins } from "@/chatjs/core/ui/slots";
import { connectorResult } from "@/chatjs/plugins/mcp/result-view";
import { ToolFallback } from "@/components/eve/tool-fallback";

const common = {
  input: { text: "Hello MCP" },
  callId: "echo",
  name: "local__echo",
  label: "local__echo",
  type: "tool",
  kind: "tool",
  stepIndex: 0,
} as const;
const parts: Extract<EveMessagePart, { type: "tool" }>[] = [
  { ...common, input: undefined, inputText: "{", state: "streaming" },
  { ...common, state: "requested" },
  {
    ...common,
    output: {
      kind: "chatjs.mcp-result",
      modelOutput: { type: "text", value: "Internal model data" },
      output: { text: "Hello MCP" },
    },
    state: "completed",
  },
  ...[false, 0, true, null, ""].map((output, index) => ({
    ...common,
    output: {
      kind: "chatjs.mcp-result",
      modelOutput: { type: "json", value: output },
      output,
    },
    state: "completed" as const,
    callId: `value-${index}`,
    name: `local__value_${index}`,
    label: `local__value_${index}`,
  })),
  {
    ...common,
    error: { code: "fixture_error", message: "Connector unavailable" },
    state: "failed",
  },
  {
    ...common,

    state: "rejected",
  },
  {
    ...common,
    callId: "malformed",
    output: {
      kind: "chatjs.mcp-result",
      output: "Archived output",
      modelOutput: "Internal model data",
    },
    state: "completed",
  },
];
const root = document.querySelector("#fixture");
if (!root) {
  throw new Error("Missing fixture root");
}
createRoot(root).render(
  <main className="mx-auto max-w-3xl space-y-6 p-6">
    <Plugins
      plugins={[{ id: "mcp", slots: [], toolResults: [connectorResult] }]}
    >
      <section className="space-y-6" id="native-mcp">
        {parts.map((part) => (
          <ToolFallback
            key={JSON.stringify(part)}
            part={part}
            compact={false}
          />
        ))}
      </section>
    </Plugins>
    <section className="space-y-6" id="removed-mcp">
      {parts
        .filter((part) => part.state === "completed")
        .map((part) => (
          <ToolFallback key={part.callId} part={part} compact={false} />
        ))}
    </section>
  </main>
);
