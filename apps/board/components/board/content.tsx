"use client";

import { startTransition, useState, useLayoutEffect, useRef } from "react";

import { hasAgentAlias } from "../../lib/workspace/mentions";
import { isDirectChannel } from "../../lib/workspace/direct";
import { channelLabel } from "../../lib/workspace/channel";
import type { WorkspaceChannel } from "../../lib/workspace/channel";
import { ScheduleList } from "./schedules";
import { NewTask } from "./new-task";
import { TaskFilters } from "./task-filters";
import { TaskList } from "./task-list";
import { ReplyMatch, ViewFilters } from "./filters";
import { BoardInbox, Follow } from "./inbox";
import {
  ChevronDown,
  CircleDot,
  ListTodo,
  MessageSquare,
} from "@/components/app-icons";
import type { MessageView } from "@vercel/board";
import type { Access } from "@vercel/board/access";
import { Button } from "@/components/ui/button";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";
import { BoardChannelActions } from "@/integrations/board/slots";
import { queryRoot } from "./use-board-view";
import { useBoardDraft } from "./drafts";
import { BoardComposer } from "./composer";
import { ActivityList } from "./activity-list";
import { BoardStatus } from "./status";
import { BoardMessage } from "./message";
import { ChannelGlyph } from "./channel-glyph";
import type { BoardClient } from "../../lib/board/client/transport";
import type { BoardLocation, Navigate } from "../../lib/board/client/location";
import type { useBoardView } from "./use-board-view";

const emptyViews = {
  tasks: "No tasks match this view.",
  inbox: "Mentions and replies will appear here.",
  activity: "No messages yet.",
  channel: "No messages yet.",
  schedules: "",
  missing: "This page is unavailable.",
};

const headers = {
  missing: { label: "Page unavailable", Icon: CircleDot },
  schedules: { label: "Scheduled", Icon: CircleDot },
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

interface ContentProps {
  board: BoardClient;
  location: BoardLocation;
  data: ReturnType<typeof useBoardView>;
  navigate: Navigate;
  navigateAfterPost: Navigate;
  live?: boolean;
  onDetails: (channel: string) => void;
  onOpen: (message: MessageView) => void;
  refresh: () => void;
  access?: Access;
}
const BoardHeader = ({
  board,
  location,
  data,
  live,
  onDetails,
  refresh,
  access,
  title,
  current,
}: ContentProps & { title: string; current?: WorkspaceChannel }) => {
  const { view } = location;
  const { me, channel } = data;
  const direct = isDirectChannel(channel);
  const Icon = direct ? MessageSquare : headers[view].Icon;
  return (
    <header className="flex min-h-14 shrink-0 items-center gap-2 border-b px-3">
      <SidebarTrigger />
      <div className="min-w-0">
        <h1
          className="flex min-w-0 items-center gap-2 text-sm font-semibold"
          aria-label={title}
        >
          {!direct && current && me && readableChannel(channel, access) ? (
            <Button
              variant="ghost"
              size="sm"
              className="min-w-0 gap-1.5 rounded-md px-1.5 text-sm font-semibold"
              aria-label={`Channel details for #${title}`}
              aria-haspopup="dialog"
              onClick={() => {
                onDetails(channel);
              }}
            >
              <ChannelGlyph />
              <span className="truncate">{title}</span>
              <ChevronDown className="text-muted-foreground size-3.5" />
            </Button>
          ) : (
            <>
              <Icon className="text-muted-foreground size-4" />
              <span className="truncate">{title}</span>
            </>
          )}
        </h1>
        {direct && (
          <p className="text-muted-foreground text-xs">
            Private direct message
          </p>
        )}
        {!direct && current?.details && current.details.topic !== "" && (
          <p
            className="text-muted-foreground truncate text-xs"
            title={current.details.topic}
          >
            {current.details.topic}
          </p>
        )}
      </div>
      {view === "tasks" && (
        <NewTask
          board={board}
          channels={data.channels.filter(
            (c) =>
              !isDirectChannel(c.path) && access?.can("post", c.path) === true
          )}
          preferred={location.channel}
          refresh={refresh}
        />
      )}
      {view === "channel" && me && readableChannel(channel, access) && (
        <div key={channel} className="ms-auto flex shrink-0 items-center gap-1">
          {live === true && (
            <span
              className="text-muted-foreground me-2 hidden items-center gap-1.5 text-xs sm:inline-flex"
              title="Connected to live updates"
            >
              <span className="size-1.5 rounded-full bg-emerald-500" />
              Live
            </span>
          )}
          <Follow board={board} refresh={refresh} target={{ channel }} />
        </div>
      )}
    </header>
  );
};
const moreLabels = {
  activity: "Load older activity",
  tasks: "Load more tasks",
  inbox: "Load older inbox items",
  channel: "Load earlier threads",
  schedules: "",
  missing: "",
};
const displayName = (data: ContentProps["data"]) => (path: string) =>
  channelLabel(
    path,
    data.channels.find((entry) => entry.path === path)?.details
  );

const FeedStatus = ({
  location,
  board,
  data,
  navigate,
  refresh,
  missing,
}: ContentProps & { missing: boolean }) => {
  const { view } = location;
  const displayChannel = displayName(data);
  const { me, loading, error, summaries } = data;
  const empty =
    view !== "tasks" &&
    [location.label, location.text, location.from].some(Boolean)
      ? "No matching threads."
      : emptyViews[view];
  return (
    <>
      {missing && (
        <div className="space-y-2 p-4 text-sm">
          This page or channel is unavailable. Check the link or your workspace
          access.
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              navigate({ view: "activity" });
            }}
          >
            Return to Activity
          </Button>
        </div>
      )}
      {view === "schedules" && me && (
        <ScheduleList
          actor={me.actor}
          board={board}
          all={Boolean(location.history)}
          onChanged={refresh}
          toggle={() => {
            navigate({ ...location, history: location.history !== true });
          }}
          open={(path, thread) => {
            navigate({ view: "channel", channel: path, thread });
          }}
        />
      )}
      {data.items && (
        <BoardInbox
          items={data.items}
          displayChannel={displayChannel}
          board={board}
          refresh={refresh}
          onOpen={(item) => {
            navigate({
              ...location,
              thread: item.thread,
              message: item.message ?? item.last.id,
              item: item.message ?? item.thread,
            });
          }}
        />
      )}
      {error && (
        <div className="flex items-center">
          <BoardStatus text="" error={error} />
          <Button size="sm" onClick={refresh}>
            Retry
          </Button>
        </div>
      )}
      {!missing &&
        !error &&
        view !== "schedules" &&
        (data.items ?? summaries).length === 0 && (
          <BoardStatus text={loading ? "Loading Board…" : empty} />
        )}
    </>
  );
};
const AskAgent = ({
  message,
  open,
}: {
  message: MessageView;
  open: () => void;
}) => {
  const { draft, edit } = useBoardDraft(message.channel, message.id);
  return (
    <Button
      size="sm"
      variant="ghost"
      disabled={draft.busy || draft.scheduling}
      onClick={() => {
        if (!hasAgentAlias(draft.text)) {
          edit({
            text: draft.text.includes("\n")
              ? `@agent\n${draft.text}`
              : `@agent ${draft.text}`,
          });
        }
        open();
      }}
    >
      Ask agent
    </Button>
  );
};

const FeedEntries = ({
  location,
  board,
  data,
  navigate,
  refresh,
  access,
  onOpen,
}: ContentProps) => {
  const { view } = location;
  const { summaries, me } = data;
  const filtered = [location.text, location.from, location.label].some(Boolean);
  const displayChannel = displayName(data);
  if (view === "activity") {
    return (
      <ActivityList
        board={board}
        items={summaries}
        displayChannel={displayChannel}
        filtered={filtered}
        location={location}
        onOpen={onOpen}
      />
    );
  }
  return view === "tasks" ? (
    <TaskList
      items={summaries}
      displayChannel={displayChannel}
      more={data.more !== undefined}
      board={board}
      selected={location.thread}
      open={(thread) => {
        navigate({ ...location, thread, message: undefined });
      }}
    />
  ) : (
    summaries.map(({ message, replies, last: reply }, i) => {
      const previous = summaries[i - 1]?.message;
      const day = new Date(message.createdAt).toLocaleDateString(undefined, {
        dateStyle: "medium",
      });
      const showDay =
        previous === undefined ||
        new Date(previous.createdAt).toLocaleDateString(undefined, {
          dateStyle: "medium",
        }) !== day;
      return (
        <div
          key={message.id}
          className="border-border/50 border-b last:border-b-0"
        >
          {showDay && (
            <div className="text-muted-foreground py-2 text-center text-xs">
              {day}
            </div>
          )}
          {filtered && (
            <ReplyMatch
              board={board}
              summary={summaries[i]}
              location={location}
              onOpen={onOpen}
            />
          )}
          <BoardMessage
            board={board}
            message={message}
            me={me}
            canReact={access?.can("react", message.channel) ?? false}
            replies={replies}
            replyActions={
              !isDirectChannel(message.channel) &&
              access?.can("post", message.channel) === true &&
              !message.deleted && (
                <AskAgent
                  message={message}
                  open={() => {
                    onOpen(message);
                  }}
                />
              )
            }
            onOpen={() => {
              onOpen(message);
            }}
            onChanged={refresh}
            compact={!showDay && previous?.by.actor === message.by.actor}
            lastReply={reply?.createdAt}
          />
        </div>
      );
    })
  );
};
const BoardFeed = (
  props: ContentProps & {
    missing: boolean;
    current?: WorkspaceChannel;
    title: string;
  }
) => {
  const { location, board, access, data, current, title, refresh } = props;
  const { view } = location;
  const { summaries, channel, more } = data;
  const feed = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const [jump, setJump] = useState(false);
  const anchor = useRef<{ id: string; offset: number }>(null);
  const latest = () => {
    const el = feed.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
      pinned.current = true;
      setJump(false);
    }
  };
  const first = summaries[0]?.message.id;
  const last = summaries.at(-1)?.message.id;
  const prior = useRef<string | null>(null);
  useLayoutEffect(() => {
    const el = feed.current;
    if (!el || !el.clientHeight || view !== "channel") {
      return;
    }
    if (anchor.current && anchor.current.id !== first) {
      const saved = anchor.current;
      const target = el.querySelector(
        `[data-message-id="${CSS.escape(saved.id)}"]`
      );
      if (target) {
        el.scrollTop += target.getBoundingClientRect().top - saved.offset;
      }
      anchor.current = null;
    } else if (pinned.current && last !== prior.current) {
      el.scrollTop = el.scrollHeight;
    }
    prior.current = last ?? null;
  });
  useLayoutEffect(() => {
    const el = feed.current;
    if (!el || view !== "channel") {
      return () => {
        /* Only channels follow the bottom. */
      };
    }
    const observer = new ResizeObserver(() => {
      if (pinned.current && el.clientHeight) {
        el.scrollTop = el.scrollHeight;
      }
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
    };
  }, [view]);
  const newestFirst = view !== "channel";
  const loadMore = more !== undefined && (
    <Button
      className="mx-auto my-2 flex"
      variant="outline"
      size="sm"
      disabled={more.pending}
      onClick={() => {
        startTransition(async () => {
          const el = feed.current;
          if (view === "channel" && el && first) {
            const currentFirst = el.querySelector("[data-message-id]");
            if (currentFirst) {
              anchor.current = {
                id: first,
                offset: currentFirst.getBoundingClientRect().top,
              };
            }
          }
          await more.fetch();
        });
      }}
    >
      {moreLabels[view]}
    </Button>
  );
  return (
    <>
      <div
        ref={feed}
        className={cn(
          "min-h-0 flex-1 overflow-y-auto [overflow-anchor:none]",
          view !== "tasks" && "p-2"
        )}
        onScroll={(e) => {
          const el = e.currentTarget;
          if (!el.clientHeight) {
            return;
          }
          pinned.current =
            el.scrollHeight - el.scrollTop - el.clientHeight < 48;
          setJump(!pinned.current);
        }}
      >
        <FeedStatus {...props} />
        {!newestFirst && loadMore}
        <FeedEntries {...props} /> {newestFirst && loadMore}
      </div>
      {view === "channel" && jump && (
        <Button
          className="self-center"
          variant="secondary"
          size="sm"
          onClick={latest}
        >
          Jump to latest ↓
        </Button>
      )}
      {view === "channel" && channel !== undefined && current && (
        <BoardComposer
          key={channel}
          board={board}
          channel={channel}
          channelName={title}
          readOnly={access?.can("post", channel) !== true}
          onQueued={latest}
          onSent={(message) => {
            latest();
            refresh();
            if (isDirectChannel(channel) && message !== undefined) {
              props.navigateAfterPost({
                view: "channel",
                channel,
                thread: message.id,
              });
            }
          }}
        />
      )}
    </>
  );
};
export const BoardContent = (props: ContentProps) => {
  const { board, location, data } = props;

  const { view } = location;
  const { channel, error, loading } = data;
  const current =
    view === "channel"
      ? data.channels.find(({ path }) => path === channel)
      : undefined;
  const { label } = headers[view];
  const title =
    view === "channel" && channel !== undefined
      ? channelLabel(channel, current?.details)
      : label;
  const { navigate } = props;
  const scope = JSON.stringify([
    view,
    channel,
    location.text,
    location.from,
    location.label,
    location.state,
    location.owner,
    location.for,
    location.show,
  ]);
  const missing =
    view === "missing" ||
    (view === "channel" && !loading && !error && !current);
  return (
    <section
      className={cn(
        "flex min-h-0 min-w-0 flex-1 flex-col",
        location.thread !== undefined &&
          (isDirectChannel(channel) ? "hidden" : "hidden lg:flex")
      )}
      aria-label={title}
    >
      <BoardHeader {...props} title={title} current={current} />
      {props.live === false && (
        <output className="bg-muted px-4 py-1 text-xs">
          Live updates disconnected. Checking for changes every 15 seconds.
        </output>
      )}
      {view === "tasks" && (
        <TaskFilters
          board={board}
          location={location}
          navigate={navigate}
          channels={data.channels}
        />
      )}
      {!missing && view !== "schedules" && view !== "tasks" && (
        <ViewFilters
          current={current}
          key={view}
          location={location}
          navigate={navigate}
          board={board}
          channels={data.channels}
        >
          {view === "channel" &&
            data.me &&
            readableChannel(channel, props.access) && (
              <BoardChannelActions
                key={channel}
                channel={channel}
                queryRoot={[...queryRoot, "channel", channel, data.me.actor]}
                loadThreads={board.threads}
                loadThread={board.thread}
                attachmentUrl={board.attachmentUrl}
                onOpen={props.onOpen}
              />
            )}
        </ViewFilters>
      )}
      <BoardFeed
        {...props}
        key={scope}
        title={title}
        missing={missing}
        current={current}
      />
    </section>
  );
};
