"use client";

import {
  QueryClient,
  QueryClientProvider,
  useQueryClient,
} from "@tanstack/react-query";
import { compileAccess } from "@vercel/board/access";
import type { MessageView } from "@vercel/board";
import { startTransition, useEffect, useState } from "react";
import type { ComponentProps, ComponentType } from "react";
import type { AccountMenu } from "@/components/shared/account-menu";
import { Plugins } from "@/chatjs/core/ui/slots";
import type { UiPlugin } from "@/chatjs/core/ui/slots";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { boardApi, makeBoardClient } from "./board-client";
import type { FactoryBoardClient } from "./board-client";
import { BoardContent } from "./board-content";
import { boardHref, boardLocation } from "./board-location";
import type { BoardLocation } from "./board-location";
import type { ThreadSearchProps } from "@/chatjs/core/ui/thread-search";
import { BoardSidebar } from "./board-sidebar";
import { BoardThread } from "./board-thread";
import { NewChannel } from "./new-channel";
import { queryRoot, useBoardView } from "./use-board-view";

interface BoardProps {
  account: ComponentProps<typeof AccountMenu>;
  initialLocation: BoardLocation;
  channelPrefix: string;
  fixture?: FactoryBoardClient;
  search?: ComponentType<ThreadSearchProps>;
  plugins?: readonly UiPlugin[];
}

const BoardPanel = ({
  board,
  account,
  initialLocation,
  channelPrefix,
  installed,
  search: Search,
}: Omit<BoardProps, "fixture"> & {
  board: FactoryBoardClient;
  installed: boolean;
}) => {
  const cache = useQueryClient();
  const [location, setLocation] = useState(initialLocation);
  const [searchOpen, setSearchOpen] = useState(false);
  if (Search === undefined && searchOpen) {
    setSearchOpen(false);
  }
  const [newChannelOpen, setNewChannelOpen] = useState(false);
  const [tasksState, setTasksState] = useState("open");
  const data = useBoardView(board, location, tasksState);
  const access = data.me ? compileAccess(data.me.can) : undefined;

  const refresh = () => {
    startTransition(async () => {
      await cache.invalidateQueries({ queryKey: queryRoot });
    });
  };
  const navigate = (next: BoardLocation) => {
    setLocation(next);
    if (installed) {
      window.history.pushState(null, "", boardHref(next));
    }
  };
  const openMessage = (message: Pick<MessageView, "id" | "channel">) => {
    setSearchOpen(false);
    navigate({
      view: location.view === "tasks" && !searchOpen ? "tasks" : "channel",
      channel: message.channel,
      thread: message.id,
    });
  };
  useEffect(() => {
    if (!installed) {
      return () => {
        /* There is no history listener in preview. */
      };
    }
    const onPop = () => {
      const path = window.location.pathname
        .split("/")
        .slice(2)
        .map(decodeURIComponent);
      const thread =
        new URLSearchParams(window.location.search).get("thread") ?? undefined;
      setLocation(boardLocation(path, thread));
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
    };
  }, [installed]);
  useEffect(() => {
    if (!Search) {
      return () => {
        /* A Board without Search owns no keyboard shortcut. */
      };
    }
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [Search]);
  useEffect(() => {
    if (!installed) {
      return () => {
        /* Fixture writes already refresh the Board. */
      };
    }
    const events = new EventSource(`${boardApi}/events`);
    let timer: number | undefined;
    const refreshOnEvent = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        startTransition(async () => {
          await cache.invalidateQueries({ queryKey: queryRoot });
        });
      }, 150);
    };
    events.addEventListener("board", refreshOnEvent);
    events.addEventListener("open", refreshOnEvent);
    return () => {
      clearTimeout(timer);
      events.close();
    };
  }, [cache, installed]);
  return (
    <SidebarProvider
      className="h-dvh min-h-0 overflow-hidden [--sidebar-width:13rem]"
      data-testid="factory-board"
    >
      <BoardSidebar
        account={account}
        channels={data.channels}
        location={location}
        navigate={navigate}
        loading={data.channelLoading}
        onSearch={
          Search
            ? () => {
                setSearchOpen(true);
              }
            : undefined
        }
        onCreateChannel={
          access?.can("post", `${channelPrefix}new`) === true
            ? () => {
                setNewChannelOpen(true);
              }
            : undefined
        }
      />
      <SidebarInset className="min-h-0 min-w-0">
        <div className="bg-background flex h-full min-h-0 min-w-0 overflow-hidden">
          <BoardContent
            board={board}
            location={location}
            data={data}
            tasksState={tasksState}
            onTaskFilter={setTasksState}
            onOpen={openMessage}
            refresh={refresh}
            access={access}
          />
          {location.thread !== undefined && (
            <BoardThread
              key={location.thread}
              id={location.thread}
              board={board}
              me={data.me}
              access={access}
              refresh={refresh}
              onClose={() => {
                navigate({ ...location, thread: undefined });
              }}
            />
          )}
        </div>
      </SidebarInset>
      {Search && searchOpen && (
        <Search
          loadThreads={board.threads}
          channels={data.channels}
          selected={data.channel}
          onSelect={openMessage}
          onClose={() => {
            setSearchOpen(false);
          }}
        />
      )}
      {newChannelOpen && (
        <NewChannel
          board={board}
          prefix={channelPrefix}
          onClose={() => {
            setNewChannelOpen(false);
          }}
          onChanged={refresh}
          onCreate={(path) => {
            setNewChannelOpen(false);
            navigate({ view: "channel", channel: path });
          }}
        />
      )}
    </SidebarProvider>
  );
};

const noPlugins: readonly UiPlugin[] = [];

export const FactoryBoard = ({
  fixture,
  plugins = noPlugins,
  ...props
}: BoardProps) => {
  // Installed Boards own their client. Preview scenes share their fixture client.
  // oxlint-disable-next-line react/hook-use-state
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } })
  );
  // oxlint-disable-next-line react/hook-use-state
  const [board] = useState(() => fixture ?? makeBoardClient({}));
  return (
    <QueryClientProvider client={client}>
      <Plugins plugins={plugins}>
        <BoardPanel
          {...props}
          board={board}
          installed={fixture === undefined}
        />
      </Plugins>
    </QueryClientProvider>
  );
};
