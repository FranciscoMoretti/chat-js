"use client";

import { useMutation } from "@tanstack/react-query";
import type { InboxItemView, MessageView } from "@vercel/board";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { readableMentions } from "../../lib/workspace/mentions";
import type { BoardClient } from "./client";
import { useBoardMembers } from "./use-board-view";

export const BoardInbox = ({
  board,
  items,
  displayChannel,
  onOpen,
  refresh,
}: {
  board: BoardClient;
  items: InboxItemView[];
  displayChannel: (path: string) => string;
  onOpen: (message: MessageView) => void;
  refresh: () => void;
}) => {
  const people = useBoardMembers(board);
  const mark = useMutation({
    mutationFn: async ({
      item,
      unread,
    }: {
      item: InboxItemView;
      unread: boolean;
    }) => await board.markInbox(item.message ?? item.thread, unread),
    onSuccess: refresh,
  });
  return (
    <div className="divide-y">
      {mark.error && (
        <p className="text-destructive p-3 text-sm" role="alert">
          {mark.error.message}
        </p>
      )}
      {items.map((item) => {
        const unread = item.unread > 0;
        return (
          <div
            className="flex items-center gap-2 p-3"
            key={item.message ?? item.thread}
          >
            <button
              type="button"
              className="hover:bg-accent min-w-0 flex-1 rounded-lg p-2 text-start"
              onClick={() => {
                if (unread) {
                  mark.mutate({ item, unread: false });
                }
                onOpen(item.first);
              }}
            >
              <span className="text-muted-foreground flex gap-2 text-xs">
                #{displayChannel(item.first.channel)}
                {item.reasons.includes("mention") && <span> Mention </span>}
                {unread && (
                  <span className="text-foreground font-medium">
                    {item.unread} unread
                  </span>
                )}
              </span>
              <span
                className={cn(
                  "mt-1 block truncate text-sm",
                  unread && "font-semibold"
                )}
              >
                {readableMentions(
                  item.first.text.split("\n")[0].replaceAll("**", ""),
                  people
                ) || "Attachment"}
              </span>
              {item.last.id !== item.first.id && (
                <span className="text-muted-foreground block truncate text-sm">
                  {readableMentions(item.last.text, people)}
                </span>
              )}
            </button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={mark.isPending}
              onClick={() => {
                mark.mutate({ item, unread: !unread });
              }}
            >
              {unread ? "Mark read" : "Mark unread"}
            </Button>
          </div>
        );
      })}
    </div>
  );
};
