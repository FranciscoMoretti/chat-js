import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, test, vi } from "vitest";

import type { ResearchUpdate } from "./research-updates-schema";

import { captureChatStory, flush } from "../../../../tools/_shared/visual";
import { DeepResearchRenderer } from "./renderer";

vi.mock("@/components/chat/chat-navigation", () => ({
  useMessageBranchId: (id: string) =>
    id === messageId ? "source-branch" : null,
}));
vi.mock("@/trpc/react", () => ({
  useTRPC: () => ({
    researchReports: {
      get: {
        queryOptions: ({
          branchId,
          callId,
        }: {
          branchId: string;
          callId: string;
        }) => ({
          queryKey: ["reports", branchId, callId],
          enabled: false,
        }),
      },
    },
  }),
}));

const toolCallId = "deep-research";
const messageId = "deep-research-message";

const started: ResearchUpdate = {
  timestamp: 0,
  title: "Planning the research",
  toolCallId,
  type: "started",
};

const searching: ResearchUpdate[] = [
  started,
  {
    message: "Comparing evidence about espresso grinders.",
    status: "running",
    title: "Researching topic",
    toolCallId,
    type: "thoughts",
  },
];

const finished: ResearchUpdate[] = [
  started,
  {
    message:
      "Alignment and burr size both matter; the sources disagree on which matters more below 64mm.",
    status: "completed",
    title: "Comparing the findings",
    toolCallId,
    type: "thoughts",
  },
  {
    message: "Drafting the report with a buying guide by budget.",
    status: "completed",
    title: "Writing the report",
    toolCallId,
    type: "writing",
  },
  { timestamp: 42_000, title: "Done", toolCallId, type: "completed" },
];

const report = {
  format: "report",
  path: "/workspace/reports/run-example/report.md",
  mediaType: "text/markdown",
  callId: "example",
  title: "Research report",
};

test("deep-research renders every state in the chat", async () => {
  const client = new QueryClient();
  client.setQueryData(["reports", "source-branch", toolCallId], {
    fileId: "4da2a0e77db144f08aac133a",
    mediaType: "text/plain",
    name: "report.md",
    size: 2048,
    url: "/api/files/4da2a0e77db144f08aac133a",
  });
  await captureChatStory("deep-research", [
    {
      label: "Starting",
      ui: (
        <DeepResearchRenderer
          isReadonly
          messageId={messageId}
          tool={{
            input: { request: "Research a launch plan" },
            state: "input-available",
            toolCallId,
          }}
        />
      ),
    },
    {
      label: "Researching a topic",
      ui: (
        <DeepResearchRenderer
          isReadonly
          messageId={messageId}
          tool={{
            input: { request: "Research a launch plan" },
            state: "input-available",
            toolCallId,
            updates: searching,
          }}
        />
      ),
    },
    {
      label: "Report written, steps expanded",
      settle: async (section) => {
        const toggle = section.querySelector("button");
        if (!toggle) {
          throw new Error("Research progress toggle missing");
        }
        await flush(() => {
          toggle.click();
        });
        await expect
          .poll(() => section.textContent)
          .toContain("Comparing the findings");
      },
      ui: (
        <DeepResearchRenderer
          isReadonly
          messageId={messageId}
          tool={{
            input: { request: "Research a launch plan" },
            output: report,
            state: "output-available",
            toolCallId,
            updates: finished,
          }}
        />
      ),
    },
    {
      label: "Saved output cannot grant a download",
      settle: (section) => {
        expect(
          section.querySelector<HTMLElement>('[title="report.md"]')
        ).toBeNull();
      },
      ui: (
        <DeepResearchRenderer
          isReadonly
          messageId={messageId}
          tool={{
            input: { request: "Research a launch plan" },
            output: {
              format: "report",
              title: report.title,
              artifact: {
                fileId: "4da2a0e77db144f08aac133a",
                mediaType: "text/plain",
                name: "report.md",
                size: 2048,
                url: "/api/files/4da2a0e77db144f08aac133a",
              },
            },
            state: "output-available",
            toolCallId,
            updates: finished,
          }}
        />
      ),
    },
    {
      label: "Published report in a shared transcript",
      settle: async (section) => {
        await expect
          .element(
            section.querySelector<HTMLElement>('[title="Download report.md"]')
          )
          .toBeVisible();
      },
      ui: (
        <DeepResearchRenderer
          isReadonly
          messageId={messageId}
          tool={{
            input: { request: "Research a launch plan" },
            output: {
              ...report,
              publishedFile: { fileId: "4da2a0e77db144f08aac133a" },
            },
            state: "output-available",
            toolCallId,
          }}
        />
      ),
    },
    {
      label: "Authorized report download",
      settle: async (section) => {
        await expect
          .element(section.querySelector<HTMLElement>('[title="report.md"]'))
          .toBeVisible();
      },
      ui: (
        <QueryClientProvider client={client}>
          <DeepResearchRenderer
            isReadonly={false}
            messageId={messageId}
            tool={{
              input: { request: "Research a launch plan" },
              output: { ...report, callId: toolCallId },
              state: "output-available",
              toolCallId,
              updates: finished,
            }}
          />
        </QueryClientProvider>
      ),
    },
    {
      label: "Clarifying questions",
      ui: (
        <DeepResearchRenderer
          isReadonly
          messageId={messageId}
          tool={{
            input: { request: "Research a launch plan" },
            output: {
              answer:
                "Is this for a home setup or a café? And roughly what budget?",
              format: "clarifying_questions",
            },
            state: "output-available",
            toolCallId,
          }}
        />
      ),
    },
    {
      label: "Research failed",
      ui: (
        <DeepResearchRenderer
          isReadonly
          messageId={messageId}
          tool={{
            errorText: "The research could not be completed.",
            input: { request: "Research a launch plan" },
            state: "output-error",
            toolCallId,
          }}
        />
      ),
    },
  ]);
});
