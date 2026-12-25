import { createToolError, createToolResult } from "@/lib/eve/tool-result";
import { expect, test, vi } from "vitest";
import { EveToolResult } from "@/components/eve/eve-tool-result";
import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";
import type { ToolRendererProps } from "@/chatjs/core/tools/define-renderer";
import type { ZodType } from "zod";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/integrations/tools/ui", async () => {
  const { z: zod } = await import("zod");
  const { createElement: reactCreateElement } = await import("react");
  const { defineToolRenderer } =
    await import("@/chatjs/core/tools/define-renderer");
  const { AttachWorkspaceFileRenderer } =
    await import("@/chatjs/tools/attach-workspace-file/renderer");
  return {
    ui: {
      "tool-attach_workspace_file": AttachWorkspaceFileRenderer,
      "tool-previewEcho": defineToolRenderer({
        inputSchema: zod.object({ text: zod.string() }),
        outputSchema: zod.object({ echoed: zod.string() }),
        preliminarySchema: zod.object({ draft: zod.string() }),
        render: ({ tool }) => {
          if (tool.state !== "output-available") {
            return reactCreateElement("p", {}, "Loading");
          }
          return reactCreateElement(
            "p",
            {},
            tool.preliminary === true ? tool.output.draft : tool.output.echoed
          );
        },
      }),
      "tool-customEcho": defineToolRenderer({
        inputSchema: zod.object({ text: zod.string() }),
        outputSchema: zod.object({ echoed: zod.string() }),
        render: ({
          tool,
          messageId,
          isReadonly,
        }: ReadonlyNativeSurface<
          ToolRendererProps<
            ZodType<{ text: string }>,
            ZodType<{ echoed: string }>
          >
        >) =>
          reactCreateElement(
            "p",
            { "data-message": messageId, "data-readonly": isReadonly },
            tool.state === "output-available" ? tool.output.echoed : "Loading"
          ),
        renderProgress: ({
          updates,
        }: {
          readonly updates: readonly { readonly label: string }[];
        }) =>
          reactCreateElement(
            "aside",
            {},
            updates.map((update) => update.label).join(", ")
          ),
        updateSchema: zod.object({ label: zod.string() }),
      }),
    },
  };
});
const renderResult = ({
  toolName,
  input,
  output,
  state = "completed",
  isReadonly = true,
}: {
  readonly input: unknown;
  readonly isReadonly?: boolean;
  readonly output: unknown;
  readonly state?: "running" | "completed";
  readonly toolName: string;
}): string =>
  renderToStaticMarkup(
    createElement(EveToolResult, {
      isReadonly,
      messageId: "message-fixture",
      part: {
        input,
        output,
        state,
        callId: "call-fixture",
        type: "tool",
        kind: "tool",
        stepIndex: 0,
        name: toolName,
        label: toolName,
      },
    })
  );

test("dispatches a custom registry renderer and preserves view context", () => {
  const html = renderResult({
    input: { text: "hello" },
    output: { echoed: "hello" },
    toolName: "customEcho",
  });
  expect(html).toContain("hello");
  expect(html).toContain('data-message="message-fixture"');
  expect(html).toContain('data-readonly="true"');
  expect(
    renderResult({
      input: { text: "hello" },
      isReadonly: false,
      output: { echoed: "hello" },
      toolName: "customEcho",
    })
  ).toContain('data-readonly="false"');
});

test("validates custom input and output before invoking its typed renderer", () => {
  for (const [input, output] of [
    [{ text: 7 }, { echoed: "hello" }],
    [{ text: "hello" }, { echoed: { invalid: true } }],
  ]) {
    const html = renderResult({
      input,
      output,
      toolName: "customEcho",
    });
    expect(html).toContain('role="alert"');
    expect(html).not.toContain("data-message");
  }
});

test("uses the installed workspace attachment renderer and rejects malformed persisted results", () => {
  expect(
    renderResult({
      input: { path: "/workspace/sample-notes.md" },
      output: {
        fileId: "abcdefghijklmnopqrstuvwx.md",
        name: "sample-notes.md",
        mediaType: "text/plain",
        size: 7,
        url: "/api/files/abcdefghijklmnopqrstuvwx.md",
      },
      toolName: "attach_workspace_file",
    })
  ).toContain("sample-notes.md");
  expect(
    renderResult({
      input: { path: "/workspace/sample-notes.md" },
      output: { size: {} },
      toolName: "attach_workspace_file",
    })
  ).toContain("This tool result could not be displayed.");
});

test("shows a failed tool instead of its loading skeleton", () => {
  const html = renderToStaticMarkup(
    createElement(EveToolResult, {
      isReadonly: true,
      messageId: "message-fixture",
      part: {
        error: {
          code: "fixture_error",
          message: "File storage unavailable",
        },
        input: {},
        state: "failed",
        callId: "call-fixture",
        name: "attach_workspace_file",
        label: "attach_workspace_file",
        type: "tool",
        kind: "tool",
        stepIndex: 0,
      },
    })
  );
  expect(html).toContain('role="alert"');
  expect(html).toContain("File storage unavailable");
  expect(html).not.toContain("skeleton");
});

test("validates receipt progress and retains completed evidence when execution fails", () => {
  const noCharge = 0;
  const updates = [
    { label: "Source found" },
    { label: 42 },
    { unexpected: "ignored" },
  ];
  const success = renderResult({
    input: { text: "hello" },
    output: createToolResult({ echoed: "hello" }, noCharge, updates),
    toolName: "customEcho",
  });
  const failure = renderResult({
    input: { text: "hello" },
    output: createToolError(noCharge, updates),
    toolName: "customEcho",
  });
  for (const html of [success, failure]) {
    expect(html).toContain("Source found");
    expect(html).not.toContain("42");
    expect(html).not.toContain("ignored");
  }
  expect(failure).toContain("The tool did not complete.");
});

test("projects validated running snapshots only to renderers that opt in", () => {
  const input = { text: "hello" };
  for (const output of [
    { draft: "Draft echo" },
    createToolResult({ draft: "Draft echo" }, 0),
  ]) {
    expect(
      renderResult({ input, output, state: "running", toolName: "previewEcho" })
    ).toContain("Draft echo");
  }
  expect(
    renderResult({
      input,
      output: createToolResult({ echoed: "Would look complete" }, 0),
      state: "running",
      toolName: "customEcho",
    })
  ).toContain("Loading");
});

test("invalid or absent snapshots keep the waiting view and final results use the final schema", () => {
  const fixtures = { input: { text: "hello" }, toolName: "previewEcho" };
  for (const output of [
    undefined,
    { draft: false },
    { echoed: "Final shape in progress" },
    createToolError(0),
  ]) {
    expect(renderResult({ ...fixtures, output, state: "running" })).toContain(
      "Loading"
    );
  }
  expect(
    renderResult({
      ...fixtures,
      output: createToolResult({ echoed: "Final echo" }, 0),
    })
  ).toContain("Final echo");
  expect(
    renderResult({ ...fixtures, output: { draft: "Only a draft" } })
  ).toContain("This tool result could not be displayed.");
});
