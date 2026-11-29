import { renderRoot, unmountRoot } from "./primitive-mount";
import { takeSnapshot } from "@uiverify/vitest";
import React from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";

import type { ui as installedToolUi } from "@/integrations/tools/ui";
import { EveToolResult } from "@/components/eve/eve-tool-result";
import { createToolError, createToolResult } from "@/lib/eve/tool-result";

import "./sandbox.css";

vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: "dark" }) }));

vi.mock("@/integrations/tools/ui", async (importOriginal) => {
  const { ui } = await importOriginal<{ ui: typeof installedToolUi }>();
  const { z } = await import("zod");
  const { defineToolRenderer } =
    await import("@/chatjs/core/tools/define-renderer");
  const schema = z.object({ text: z.string() });
  return {
    ui: {
      ...ui,
      "tool-preview": defineToolRenderer({
        inputSchema: z.object({}),
        outputSchema: schema,
        preliminarySchema: schema,
        render: ({ tool }) => (
          <details className="rounded-lg border p-4">
            <summary>
              {tool.state === "output-available" && tool.preliminary !== true
                ? "Completed"
                : "Generating"}
            </summary>
            {tool.state === "output-available" && <p>{tool.output.text}</p>}
          </details>
        ),
      }),
    },
  };
});

const common = {
  input: {},
  state: "completed",
  callId: "fixture",
  type: "tool",
  kind: "tool",
  stepIndex: 0,
} as const;

test("failed research keeps validated progress alongside its error", async () => {
  document.documentElement.classList.add("dark");
  const container = document.createElement("main");
  container.style.cssText = "padding:24px;background:#171717;width:900px";
  document.body.append(container);
  const root = createRoot(container);
  try {
    await renderRoot(
      root,
      <EveToolResult
        isReadonly
        messageId="research"
        part={{
          ...common,
          output: createToolError(0.05, [
            {
              message: "Compared the available evidence.",
              status: "completed",
              title: "Analysis completed before failure",
              toolCallId: "fixture",
              type: "thoughts",
            },
            { title: "Untrusted update", type: "invalid" },
          ]),
          input: { request: "Research source evidence" },
          name: "deepResearch",
          label: "deepResearch",
        }}
      />
    );
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      "The tool did not complete."
    );
    expect(container.textContent).toContain(
      "Analysis completed before failure"
    );
    expect(container.textContent).not.toContain("Untrusted update");
    await takeSnapshot("failed-research-progress");
  } finally {
    await unmountRoot(root);
    container.remove();
  }
});

test("running research displays progress without a completed result", async () => {
  document.documentElement.classList.add("dark");
  const container = document.createElement("main");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await renderRoot(
      root,
      <EveToolResult
        isReadonly
        messageId="research"
        part={{
          ...common,
          state: "running",
          input: { request: "Research source evidence" },
          name: "deepResearch",
          label: "deepResearch",
          output: createToolResult({ format: "progress" }, 0, [
            {
              type: "thoughts",
              title: "Reviewing evidence",
              status: "running",
              message: "Comparing sources.",
              toolCallId: "fixture",
            },
          ]),
        }}
      />
    );
    expect(container.textContent).toContain("Reviewing evidence");
    expect(container.querySelector('[role="alert"]')).toBeNull();
    await takeSnapshot("running-research-progress");
  } finally {
    await unmountRoot(root);
    container.remove();
  }
});

const previewResult = (state: "running" | "completed", text: string) => (
  <EveToolResult
    isReadonly
    messageId="preview"
    part={{
      ...common,
      name: "preview",
      label: "Preview",
      state,
      output: createToolResult({ text }, 0),
    }}
  />
);

test("preliminary output updates in place and settles as final", async () => {
  document.documentElement.classList.add("dark");
  const container = document.createElement("main");
  container.style.cssText = "padding:24px;background:#171717;width:480px";
  document.body.append(container);
  const root = createRoot(container);
  try {
    await renderRoot(root, previewResult("running", "Draft preview"));
    const details = container.querySelector("details");
    if (details === null) {
      throw new Error("Expected the tool output preview");
    }
    details.open = true;
    expect(container.textContent).toContain("Generating");
    expect(container.textContent).toContain("Draft preview");
    await takeSnapshot("preliminary-tool-output");
    await renderRoot(root, previewResult("completed", "Final preview"));
    expect(container.querySelector("details")).toBe(details);
    expect(details.open).toBe(true);
    expect(details.textContent).toContain("Completed");
    expect(details.textContent).toContain("Final preview");
    expect(details.textContent).not.toContain("Draft preview");
  } finally {
    await unmountRoot(root);
    container.remove();
  }
});
