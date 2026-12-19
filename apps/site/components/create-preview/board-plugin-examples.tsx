"use client";

import { Bell, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { z } from "zod";
import { FileViewerActions } from "@/components/file-viewer-actions";
import type { BoardLocation } from "@/components/board/location";
import { boardPreviewSchema } from "../../../../packages/registry/installation-catalog";
import type { BoardPreviewExample } from "../../../../packages/registry/installation-catalog";
import fixtures from "./board-preview-fixtures.mts";
import { boardPreviewScenes } from "./board-preview-paths.mts";

export const exampleList = z.array(
  z.object({
    source: z.string(),
    example: boardPreviewSchema,
  })
);

export type BoardExampleRequest = z.infer<typeof exampleList>[number];

const samples = {
  math: "**Release health**\n\nWe published 48 of the 50 planned posts. Our completion rate is\n\n$$\n\\frac{48}{50} \\times 100 = 96\\%\n$$",
  diagram:
    "**Publishing workflow**\n\nEach article goes through a review before publication.\n\n```mermaid\ngraph LR\n  Draft --> Review --> Publish\n```",
  title:
    "Could we collect everything we need for the **social card rollout** in one place?\n\nLet’s confirm the fallback image, title length and launch date.",
};

export const agentReply: BoardLocation = {
  view: "channel",
  channel: "workspace/web",
  thread: fixtures.decision,
  message: fixtures.messages.find((post) => post.re === fixtures.decision)?.id,
};

export const exampleLocation = (
  example: BoardPreviewExample,
  sampleThread: (text: string) => string
): BoardLocation | undefined => {
  if (example === "agent-reply") {
    return agentReply;
  }
  if (example === "channel" || example === "thread") {
    return boardPreviewScenes[`preview-board-${example}`];
  }
  if (example === "math" || example === "diagram" || example === "title") {
    return {
      view: "channel",
      channel: "workspace/docs",
      thread: sampleThread(samples[example]),
    };
  }
  return undefined;
};

// Let the registered viewer own the dialog, keyboard handling and dismissal.
const OpenViewer = ({ open }: { open: () => void }) => {
  const opened = useRef(false);
  useEffect(() => {
    if (!opened.current) {
      opened.current = true;
      open();
    }
  }, [open]);
  return null;
};

const mediaTypes = {
  image: "image/jpeg",
  video: "video/mp4",
  spreadsheet: "text/csv",
};

export const BoardExample = ({
  example,
  dismiss,
  onVisit,
}: {
  example: BoardPreviewExample;
  dismiss: () => void;
  onVisit: () => void;
}) => {
  if (example === "notification") {
    return (
      <output
        aria-label="Sample notification"
        className="bg-popover text-popover-foreground fixed end-4 top-4 z-50 flex w-80 max-w-[calc(100%-2rem)] items-start rounded-xl border shadow-lg"
      >
        <button
          type="button"
          onClick={onVisit}
          className="flex flex-1 items-start gap-3 p-3 text-start"
        >
          <span className="bg-muted flex size-9 shrink-0 items-center justify-center rounded-lg">
            <Bell className="size-4" />
          </span>
          <span className="grid gap-0.5">
            <span className="text-muted-foreground text-xs">
              Board · Sample notification
            </span>
            <span className="text-sm font-medium">Thread reply</span>
          </span>
        </button>
        <button
          type="button"
          className="text-muted-foreground hover:text-foreground p-3"
          aria-label="Dismiss sample notification"
          onClick={dismiss}
        >
          <X className="size-4" />
        </button>
      </output>
    );
  }
  if (example !== "image" && example !== "video" && example !== "spreadsheet") {
    return null;
  }
  const file = fixtures.messages
    .find(({ id }) => id === fixtures.thread)
    ?.attachments.find(({ type }) => type === mediaTypes[example]);
  return file ? (
    <FileViewerActions
      file={{
        name: file.name,
        mediaType: file.type,
        url: fixtures.assets[file.id],
      }}
      renderTrigger={(open) => <OpenViewer open={open} />}
    />
  ) : null;
};
