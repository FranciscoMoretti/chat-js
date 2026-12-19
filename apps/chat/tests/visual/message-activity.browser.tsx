import { BashOutput } from "@/components/eve/bash-output";
import { ToolActivity } from "@/components/part/tool-activity";
import { ToolInput, ToolOutput } from "@/components/part/tool-data";
import { ReasoningPart } from "@/components/part/message-reasoning";
import { expect, test } from "vitest";
import { captureChatStory } from "../../../../packages/registry/src/tools/_shared/visual";
import "./sandbox.css";

const states = [
  "input-streaming",
  "input-available",
  "approval-requested",
  "approval-responded",
  "output-denied",
  "output-error",
  "output-available",
] as const;

test("native traces preserve all tool states and falsy outputs", async () => {
  await captureChatStory("message-activity", [
    ...states.map((state) => ({
      label: state,
      ui: (
        <ToolActivity defaultOpen title="Lookup inventory" state={state}>
          <ToolInput input={{ product: "ChatJS" }} />
          <ToolOutput
            output={
              state === "output-available" ? { available: true } : undefined
            }
            errorText={
              state === "output-error"
                ? "Provider unavailable. Try again."
                : undefined
            }
          />
        </ToolActivity>
      ),
    })),
    ...[false, 0, "", null].map((output) => ({
      label: `Output: ${JSON.stringify(output)}`,
      ui: (
        <ToolActivity defaultOpen title="Result" state="output-available">
          <ToolOutput output={output} />
        </ToolActivity>
      ),
    })),
    {
      label: "Streaming reasoning",
      ui: (
        <ReasoningPart content="Comparing the available evidence." isLoading />
      ),
    },
    {
      label: "Code execution",
      ui: (
        <BashOutput
          output={{
            status: "completed",
            exitCode: 0,
            stdout: "Hello",
            stderr: "",
            truncated: false,
          }}
        />
      ),
      settle: (section) => {
        expect(section.textContent).toContain("Hello");
        expect(section.textContent).toContain("Exit code: 0");
      },
    },
  ]);
});
