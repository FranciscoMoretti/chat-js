"use client";

import {
  QueryClient,
  QueryClientProvider,
  useQueryClient,
} from "@tanstack/react-query";
import { compileAccess } from "@vercel/board/access";
import type { MessageView } from "@vercel/board";
import {
  startTransition,
  useCallback,
  useEffect,
  useEffectEvent,
  useState,
} from "react";
import type { ComponentProps } from "react";
import type { AccountMenu } from "@/components/account-menu";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { boardApi, makeBoardClient } from "./board-client";
import type { FactoryBoardClient } from "./board-client";
import { BoardDrafts } from "./board-drafts";
import { BoardContent } from "./board-content";
import { boardHref, boardLocation } from "./board-location";
import type { BoardLocation } from "./board-location";
import { ThreadSearch } from "@/components/board-slots";
import { BoardSidebar } from "./board-sidebar";
import { BoardThread } from "./board-thread";
import { NewChannel } from "./new-channel";
import { queryRoot, useBoardView } from "./use-board-view";

interface BoardProps {
  name: string;
  account: ComponentProps<typeof AccountMenu>;
  initialLocation: BoardLocation;
  channelPrefix: string;
  fixture?: FactoryBoardClient;
  directUploads?: boolean;
  onBoardEvent?: (
    data: string,
    actor: string,
    board: FactoryBoardClient,
    signal: AbortSignal
  ) => void;
}

const BoardPanel = ({
  board,
  name,
  account,
  initialLocation,
  channelPrefix,
  installed,
  onBoardEvent,
}: Omit<BoardProps, "fixture" | "directUploads"> & {
  board: FactoryBoardClient;
  installed: boolean;
}) => {
  const hasSearch = ThreadSearch.useHasContent();
  const cache = useQueryClient();
  const [location, setLocation] = useState(initialLocation);
  const [searchOpen, setSearchOpen] = useState(false);
  if (!hasSearch && searchOpen) {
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
  const navigate = useCallback(
    (next: BoardLocation) => {
      setLocation(next);
      if (installed) {
        window.history.pushState(null, "", boardHref(next));
      }
    },
    [installed]
  );
  const openMessage = (message: Pick<MessageView, "id" | "channel">) => {
    setSearchOpen(false);
    navigate({
      view:
        (location.view === "tasks" || location.view === "inbox") && !searchOpen
          ? location.view
          : "channel",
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
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.repeat) {
        return;
      }
      if (
        event.key === "Escape" &&
        location.thread !== undefined &&
        !document.querySelector(
          '[role="dialog"], [role="menu"], [role="alertdialog"]'
        )
      ) {
        event.preventDefault();
        navigate({ ...location, thread: undefined });
      }
    };
    // Handle app search before a containing preview forwards unclaimed shortcuts.
    const onSearch = (event: KeyboardEvent) => {
      if (
        !event.defaultPrevented &&
        !event.isComposing &&
        !event.repeat &&
        hasSearch &&
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "k"
      ) {
        event.preventDefault();
        setSearchOpen(true);
      }
    };
    document.addEventListener("keydown", onSearch, true);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onSearch, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [hasSearch, location, navigate]);
  const receive = useEffectEvent(
    (event: MessageEvent<string>, signal: AbortSignal) => {
      if (data.me) {
        onBoardEvent?.(event.data, data.me.actor, board, signal);
      }
    }
  );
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
    const controller = new AbortController();
    events.addEventListener("board", (event: MessageEvent<string>) => {
      refreshOnEvent();
      receive(event, controller.signal);
    });
    events.addEventListener("open", refreshOnEvent);
    return () => {
      clearTimeout(timer);
      controller.abort();
      events.close();
    };
  }, [cache, installed]);
  return (
    <SidebarProvider
      className="h-dvh min-h-0 overflow-hidden [--sidebar-width:13rem]"
      data-testid="factory-board"
    >
      <BoardSidebar
        name={name}
        account={account}
        channels={data.channels}
        unread={data.unread}
        location={location}
        navigate={navigate}
        loading={data.channelLoading}
        onSearch={
          hasSearch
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
      <BoardDrafts key={data.me?.actor}>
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
                link={installed ? boardHref(location) : undefined}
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
      </BoardDrafts>
      {hasSearch && searchOpen && (
        <ThreadSearch
          queryRoot={queryRoot}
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

export const FactoryBoard = ({
  fixture,
  directUploads,
  ...props
}: BoardProps) => {
  // Installed Boards own their client. Preview scenes share their fixture client.
  // oxlint-disable-next-line react/hook-use-state
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } })
  );
  // oxlint-disable-next-line react/hook-use-state
  const [board] = useState(() => fixture ?? makeBoardClient({ directUploads }));
  return (
    <QueryClientProvider client={client}>
      <BoardPanel {...props} board={board} installed={fixture === undefined} />
    </QueryClientProvider>
  );
};
