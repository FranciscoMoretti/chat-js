"use client";
import { ArtifactDownloadAction } from "@/chatjs/shared/artifacts/artifact-download-action";
import { createFileUrl } from "@/lib/file-url";
import { researchInput, researchOutput } from "./schemas";
import React from "react";
import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";
import { ReasonSearchResearchProgress } from "./progress";
import { ResearchUpdateSchema } from "./research-updates-schema";
import type { ToolRendererProps } from "@/chatjs/core/tools/define-renderer";
import { defineToolRenderer } from "@/chatjs/core/tools/define-renderer";
import { ReportFile, WorkspaceReport } from "./report-file";

export const DeepResearchRenderer = defineToolRenderer({
  placement: "message",
  inputSchema: researchInput,
  outputSchema: researchOutput,
  render: ({
    tool,
    isReadonly,
    messageId,
  }: ReadonlyNativeSurface<
    ToolRendererProps<typeof researchInput, typeof researchOutput>
  >) => {
    const result = tool.state === "output-available" ? tool.output : undefined;
    let file = <WorkspaceReport />;
    if (result?.format === "report") {
      if (result.publishedFile) {
        file = (
          <ArtifactDownloadAction
            artifact={{
              name: "report.md",
              mediaType: "text/plain",
              url: createFileUrl(result.publishedFile.fileId),
            }}
            filename="report.md"
            label="Download report.md"
          />
        );
      } else if (!isReadonly && result.callId === tool.toolCallId) {
        file = <ReportFile messageId={messageId} callId={tool.toolCallId} />;
      }
    }
    let content = <output>Researching…</output>;
    if (result && result.format !== "progress") {
      content =
        result.format === "clarifying_questions" ? (
          <p>{result.answer}</p>
        ) : (
          <div className="space-y-1">
            <p className="font-medium">{result.title}</p>
            {file}
          </div>
        );
    }
    return <div className="space-y-3">{content}</div>;
  },
  renderProgress: ReasonSearchResearchProgress,
  updateSchema: ResearchUpdateSchema,
});
