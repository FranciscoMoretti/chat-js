"use client";

import type { MessageView, ThreadSummaryView } from "@vercel/board";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { MessageSquare } from "@/components/app-icons";
import { readableMentions } from "../../lib/workspace/mentions";
import { authorName } from "../../lib/workspace/member";
import { useBoardMembers } from "./use-board-view";
import type { BoardLocation } from "../../lib/board/client/location";
import type { BoardClient } from "../../lib/board/client/transport";
import { ReplyMatch } from "./filters";

const activityTime = new Intl.DateTimeFormat("en", {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});
export const ActivityList = ({
  board,
  location,
  onOpen,
  items,
  displayChannel,
  filtered,
}: {
  board: BoardClient;
  items: readonly ThreadSummaryView[];
  displayChannel: (path: string) => string;
  filtered: boolean;
  location: BoardLocation;
  onOpen: (message: MessageView) => void;
}) => {
  const members = useBoardMembers(board);
  return (
    <div className="divide-y">
      {items.map((summary) => {
        const { message, last, replies } = summary;
        const post = last ?? message;
        const name = authorName(post, members, board.authorLabels);
        const subject = readableMentions(
          message.text.split("\n")[0].replaceAll("**", ""),
          members
        );
        const body = readableMentions(
          post.text.replaceAll("**", "").replace(/\n\n/u, " · "),
          members
        );
        return (
          <div key={message.id}>
            <button
              type="button"
              aria-current={location.thread === message.id}
              onClick={() => {
                onOpen(post);
              }}
              className="hover:bg-muted/50 aria-current:bg-muted flex w-full gap-3 rounded-md px-3 py-3.5 text-start text-sm"
            >
              <Avatar className="size-8">
                <AvatarImage src={post.author?.avatar ?? undefined} alt="" />
                <AvatarFallback>
                  {name.slice(0, 2).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <span className="min-w-0 flex-1 space-y-1">
                <span className="flex items-baseline gap-2">
                  <span className="truncate font-medium">{name}</span>
                  <span
                    className="text-muted-foreground truncate text-xs"
                    title={message.channel}
                  >
                    #{displayChannel(message.channel)}
                  </span>
                  <time
                    className="text-muted-foreground ms-auto shrink-0 text-xs"
                    dateTime={post.createdAt}
                  >
                    {activityTime.format(new Date(post.createdAt))}
                  </time>
                </span>
                {last && (
                  <span className="text-muted-foreground block truncate text-xs">
                    Replied to {subject || "an attachment"}
                  </span>
                )}
                <span className="line-clamp-2 break-words">
                  {body || (post.attachments[0]?.name ?? "Open message")}
                </span>
                {replies > 0 && (
                  <span className="text-muted-foreground flex items-center gap-1 text-xs">
                    <MessageSquare className="size-3" />
                    {replies} {replies === 1 ? "reply" : "replies"}
                  </span>
                )}
              </span>
            </button>
            {filtered && (
              <ReplyMatch
                board={board}
                summary={summary}
                location={location}
                onOpen={onOpen}
              />
            )}
          </div>
        );
      })}
    </div>
  );
};
