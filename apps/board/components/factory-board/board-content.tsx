"use client";

import { startTransition } from "react";
import { BoardInbox } from "./board-inbox";
import { CircleDot, ListTodo, MessageSquare } from "@/components/app-icons";
import type { MessageView } from "@vercel/board";
import type { Access } from "@vercel/board/access";
import { Button } from "@/components/ui/button";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";
import { BoardChannelActions } from "@/components/board-slots";
import { queryRoot } from "./use-board-view";
import { BoardComposer } from "./board-composer";
import { BoardMessage } from "./board-message";
import { ChannelGlyph } from "./channel-glyph";
import type { FactoryBoardClient } from "./board-client";
import type { BoardLocation } from "./board-location";
import type { useBoardView } from "./use-board-view";

export const shortChannel = (channel: string) =>
  channel.split("/").at(-1) ?? channel;

export const BoardStatus = ({
  text,
  error,
}: {
  text: string;
  error?: Error | null;
}) => {
  const failed = error instanceof Error;
  return (
    <p
      role={failed ? "alert" : "status"}
      className={cn(
        "px-4 py-5 text-sm",
        failed ? "text-destructive" : "text-muted-foreground"
      )}
    >
      {error?.message ?? text}
    </p>
  );
};

const headers = {
  channel: { label: "Channel", Icon: ChannelGlyph },
  inbox: { label: "Inbox", Icon: CircleDot },
  activity: { label: "Activity", Icon: MessageSquare },
  tasks: { label: "Tasks", Icon: ListTodo },
};

const readableChannel = (
  channel: string | undefined,
  access?: Access
): channel is string =>
  channel !== undefined && access?.can("read", channel) === true;

export const BoardContent = ({
  board,
  location,
  data,
  tasksState,
  onTaskFilter,
  onOpen,
  refresh,
  access,
}: {
  board: FactoryBoardClient;
  location: BoardLocation;
  data: ReturnType<typeof useBoardView>;
  tasksState: string;
  onTaskFilter: (state: string) => void;
  onOpen: (message: MessageView) => void;
  refresh: () => void;
  access?: Access;
}) => {
  const { view } = location;
  const { channel, me, summaries, error, loading, more } = data;
  const { Icon, label } = headers[view];
  const title =
    view === "channel" && channel !== undefined ? shortChannel(channel) : label;
  const empty =
    view === "tasks" ? "No tasks match this view." : "No messages yet.";
  const loadMore = more !== undefined && (
    <Button
      className="self-center"
      variant="outline"
      size="sm"
      disabled={more.pending}
      onClick={() => {
        startTransition(async () => {
          await more.fetch();
        });
      }}
    >
      {view === "tasks" ? "Load more tasks" : "Load earlier threads"}
    </Button>
  );
  return (
    <section
      className={cn(
        "flex min-h-0 min-w-0 flex-1 flex-col",
        location.thread !== undefined && "hidden lg:flex"
      )}
      aria-label={title}
    >
      <header className="flex min-h-14 shrink-0 items-center gap-2 border-b px-3">
        <SidebarTrigger />
        <Icon className="text-muted-foreground size-4" />
        <h1 className="truncate text-sm font-semibold">{title}</h1>
        {view === "channel" && me && readableChannel(channel, access) && (
          <div className="ms-auto flex items-center gap-1 empty:hidden">
            <BoardChannelActions
              key={channel}
              channel={channel}
              queryRoot={[...queryRoot, me.actor]}
              loadThreads={board.threads}
              loadThread={board.thread}
              attachmentUrl={board.attachmentUrl}
              onOpen={onOpen}
            />
          </div>
        )}
        {view === "tasks" && (
          <select
            aria-label="Task status"
            className="bg-background ms-auto rounded-md border px-2 py-1 text-sm"
            value={tasksState}
            onChange={(event) => {
              onTaskFilter(event.target.value);
            }}
          >
            <option value="open">Open tasks</option>
            <option value="all">All tasks</option>
            <option value="ready">Ready</option>
            <option value="waiting">Waiting</option>
            <option value="claimed">Claimed</option>
            <option value="blocked">Blocked</option>
            <option value="failed">Failed</option>
            <option value="canceled">Canceled</option>
            <option value="completed">Completed</option>
          </select>
        )}
      </header>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-2 py-2">
        {data.items && (
          <BoardInbox
            items={data.items}
            board={board}
            onOpen={onOpen}
            refresh={refresh}
          />
        )}
        {(error instanceof Error || (data.items ?? summaries).length === 0) && (
          <BoardStatus
            text={
              loading
                ? "Loading Board…"
                : view === "inbox"
                  ? "Mentions and replies will appear here."
                  : empty
            }
            error={error}
          />
        )}
        {view !== "tasks" && view !== "inbox" && loadMore}
        {summaries.map(({ message, replies }) => (
          <div
            key={message.id}
            className="border-border/50 border-b last:border-b-0"
          >
            {view === "activity" && (
              <span className="text-muted-foreground px-3 text-xs">
                #{shortChannel(message.channel)}
              </span>
            )}
            <BoardMessage
              board={board}
              message={message}
              me={me}
              canReact={access?.can("react", message.channel) ?? false}
              replies={replies}
              onOpen={() => {
                onOpen(message);
              }}
              onChanged={refresh}
            />
          </div>
        ))}
        {(view === "tasks" || view === "inbox") && loadMore}
      </div>
      {view === "channel" && channel !== undefined && (
        <BoardComposer
          key={channel}
          board={board}
          channel={channel}
          readOnly={access?.can("post", channel) !== true}
          onSent={refresh}
        />
      )}
    </section>
  );
};
