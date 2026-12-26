"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import type { BoardClient } from "../../lib/board/client/transport";
import { readableMentions } from "../../lib/workspace/mentions";
import { useBoardMembers } from "./use-board-view";
import { sendText, discard, pendingPosts } from "../../lib/board/client/outbox";

export const PendingPosts = ({
  board,
  channel,
  thread,
  readOnly,
}: {
  board: BoardClient;
  channel: string;
  thread?: string;
  readOnly: boolean;
}) => {
  const cache = useQueryClient();
  const members = useBoardMembers(board);
  const { data } = useQuery(pendingPosts(channel, thread));
  if (data === undefined || data.length === 0) {
    return null;
  }
  return (
    <div
      aria-live="polite"
      className="max-h-44 space-y-2 overflow-y-auto pb-2"
      data-testid="pending-posts"
    >
      {data.map((post) => (
        <div
          className="text-muted-foreground space-y-1 px-2 text-sm"
          key={post.input.id}
        >
          {post.echoed !== true && (
            <p className="break-words whitespace-pre-wrap">
              {readableMentions(post.input.text, members)}
            </p>
          )}
          {post.error === undefined ? (
            <span className="text-xs">
              {post.sent === true ? "Refreshing…" : "Sending…"}
            </span>
          ) : (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span role="alert" className="text-destructive">
                {post.sent === true
                  ? "Sent · Couldn’t refresh"
                  : `Unsent · ${post.error}`}
              </span>
              <Button
                size="sm"
                disabled={readOnly}
                onClick={() => {
                  void sendText(cache, board, post);
                }}
              >
                {post.sent === true ? "Refresh" : "Retry"}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  discard(cache, post);
                }}
              >
                {post.sent === true ? "Dismiss" : "Discard"}
              </Button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
};
