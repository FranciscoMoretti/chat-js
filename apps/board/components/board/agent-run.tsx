"use client";
import { workspaceUrl } from "../../lib/workspace/url";

import type { MessageView } from "@vercel/board";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Loader2 } from "@/components/app-icons";
import { Button } from "@/components/ui/button";
import { boardRun } from "../../lib/workspace/run";
import type { RunCommand } from "../../lib/workspace/run";
import { queryRoot } from "./use-board-view";

const labels = {
  starting: "Agent is starting",
  running: "Agent is working",
  completed: "Agent finished",
  cancelled: "Agent stopped",
  failed: "Agent couldn’t finish",
};

const RunStatus = ({
  thread,
  mention,
  privateAgent,
}: {
  privateAgent: boolean;
  thread: string;
  mention: string;
}) => {
  const endpoint = workspaceUrl(
    `/api/board-runs/${encodeURIComponent(thread)}`
  );
  const status = useQuery({
    queryKey: [...queryRoot, "run", thread, mention],
    queryFn: async ({ signal }) => {
      const response = await fetch(endpoint, { signal });
      if (!response.ok) {
        throw new Error("Agent status unavailable.");
      }
      return boardRun.nullable().parse(await response.json());
    },
    refetchInterval: ({ state }) => {
      const run = state.data;
      if (run?.status === "running" || run?.status === "starting") {
        return 1500;
      }
      // A watcher can start after the post is already visible to the thread.
      return run?.post !== mention && state.dataUpdateCount < 8 ? 2000 : false;
    },
    retry: 1,
  });
  const command = useMutation({
    mutationFn: async (input: RunCommand) => {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!response.ok && response.status !== 409) {
        throw new Error("Could not update the agent. Try again.");
      }
    },
    onSettled: async () => {
      await status.refetch();
    },
  });
  const run = status.data;
  if (status.error) {
    return (
      <output className="text-muted-foreground px-4 pt-2 text-xs">
        {status.error.message}
      </output>
    );
  }
  if (!run) {
    return null;
  }
  const { sequence, control } = run;
  return (
    <div className="px-4 pt-2 text-xs">
      <div className="text-muted-foreground flex min-h-7 items-center gap-2">
        {(run.status === "running" || run.status === "starting") && (
          <Loader2 aria-hidden className="size-3.5 animate-spin" />
        )}
        <output>
          {privateAgent && run.status === "running"
            ? "Agent is typing…"
            : labels[run.status]}
        </output>
        {control && (
          <Button
            size="sm"
            variant="outline"
            className="ms-auto"
            disabled={command.isPending}
            onClick={() => {
              command.mutate({ sequence, action: control });
            }}
          >
            {control === "cancel" ? "Stop agent" : "Retry agent"}
          </Button>
        )}
      </div>
      {command.error && <p role="alert">{command.error.message}</p>}
    </div>
  );
};

export const BoardAgentRun = ({
  root,
  replies,
  preview,
  privateAgent,
}: {
  privateAgent: boolean;
  root: MessageView;
  replies: MessageView[];
  preview: boolean;
}) => {
  if (preview || root.deleted) {
    return null;
  }
  const mention = [root, ...replies].findLast((message) =>
    message.text.includes("@")
  );
  return mention ? (
    <RunStatus
      privateAgent={privateAgent}
      key={root.id}
      thread={root.id}
      mention={mention.id}
    />
  ) : null;
};
