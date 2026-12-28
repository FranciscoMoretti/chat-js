"use client";

import { workspaceKey } from "../../lib/workspace/policy";

import { useQueryClient } from "@tanstack/react-query";
import { BoardQueryProvider } from "../../providers/board-query-provider";
import { compileAccess } from "@vercel/board/access";
import type { MessageView } from "@vercel/board";
import {
  startTransition,
  useCallback,
  useEffect,
  useLayoutEffect,
  useState,
  useImperativeHandle,
  useRef,
} from "react";
import type { ComponentProps, Ref } from "react";
import type { AccountMenu } from "@/components/account-menu";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { makeBoardClient } from "../../lib/board/client/transport";
import type { BoardClient } from "../../lib/board/client/transport";
import { useBoardEvents, messageHref } from "./use-board-events";
import { destinations, Jump } from "./jump";
import { BoardDrafts, clearBoardDrafts } from "./drafts";
import { BoardContent } from "./content";
import { boardHref, boardLocation } from "../../lib/board/client/location";
import type { BoardLocation, Navigate } from "../../lib/board/client/location";
import { channelLabel } from "../../lib/workspace/channel";
import { BoardLiveEvents, ThreadSearch } from "@/integrations/board/slots";
import type { WorkspaceMenu } from "./workspace-switcher";
import { BoardSidebar } from "./sidebar";
import { BoardThread } from "./thread";
import { ChannelDetails } from "./channel-details";
import { NewChannel } from "./new-channel";
import { searchReaders, searchText } from "../../lib/board/client/search";
import { queryRoot, useBoardMembers, useBoardView } from "./use-board-view";

interface BoardProps {
  name: string;
  account: ComponentProps<typeof AccountMenu>;
  initialLocation: BoardLocation;
  navigationRef?: Ref<Navigate>;
  onOpenSettings?: (section: string) => void;
  channelPrefix: string;
  menu?: WorkspaceMenu;
  fixture?: BoardClient;
  directUploads?: boolean;
  userId?: string;
}

const sidebarLayout = (menu?: WorkspaceMenu) =>
  menu
    ? "h-dvh min-h-0 overflow-hidden [--sidebar-width:15rem]"
    : "h-dvh min-h-0 overflow-hidden [--sidebar-width:13rem]";
const draftActor = (actor: string | undefined, menu?: WorkspaceMenu) =>
  actor !== undefined && menu ? workspaceKey(menu.active.id, actor) : actor;
const liveScope = (menu?: WorkspaceMenu) => {
  if (!menu) {
    throw new Error("Live events require an active workspace.");
  }
  return menu.active.id;
};
const BoardPanel = ({
  board,
  menu,
  name,
  account,
  initialLocation,
  navigationRef,
  onOpenSettings,
  channelPrefix,
  installed,
  userId,
}: Omit<BoardProps, "fixture" | "directUploads"> & {
  board: BoardClient;
  installed: boolean;
}) => {
  const members = useBoardMembers(board);
  const hasSearch = ThreadSearch.useHasContent();
  const cache = useQueryClient();
  const [location, setLocation] = useState(initialLocation);
  const currentLocation = useRef(initialLocation);
  const pendingAgent = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      pendingAgent.current?.abort();
      pendingAgent.current = null;
    };
  }, []);
  const changeLocation = useCallback((next: BoardLocation) => {
    pendingAgent.current?.abort();
    pendingAgent.current = null;
    currentLocation.current = next;
    setLocation(next);
  }, []);
  const beginAgentNavigation = () => {
    pendingAgent.current?.abort();
    const request = new AbortController();
    pendingAgent.current = request;
    return {
      signal: request.signal,
      finish: () => {
        if (pendingAgent.current === request) {
          pendingAgent.current = null;
        }
      },
    };
  };
  const [searchOpen, setSearchOpen] = useState(false);
  const [jump, setJump] = useState(false);
  const live = useBoardEvents(installed);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (installed && board.hasLiveClaims()) {
        event.preventDefault();
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
    };
  }, [board, installed]);
  const returnFocus = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (location.thread !== undefined) {
      return;
    }
    returnFocus.current?.focus({ preventScroll: true });
    returnFocus.current = null;
  }, [location.thread]);
  const [detailsPath, setDetailsPath] = useState<string>();
  const [newChannelOpen, setNewChannelOpen] = useState(false);
  const data = useBoardView(
    board,
    { ...location, text: searchText(location.text, members) },
    channelPrefix
  );
  const detailsChannel = data.channels.find(
    (item) => item.path === detailsPath
  );
  const access = data.me ? compileAccess(data.me.can) : undefined;

  const refresh = () => {
    startTransition(async () => {
      await cache.invalidateQueries({ queryKey: queryRoot });
    });
  };
  const navigate = useCallback(
    (next: BoardLocation, replace = false) => {
      if (
        Boolean(next.thread) &&
        location.thread === undefined &&
        document.activeElement instanceof HTMLElement
      ) {
        returnFocus.current = document.activeElement;
      }
      setJump(false);
      setDetailsPath(undefined);
      setSearchOpen(false);
      changeLocation(next);
      if (installed) {
        window.history[replace ? "replaceState" : "pushState"](
          null,
          "",
          boardHref(next)
        );
      }
    },
    [changeLocation, installed, location.thread]
  );
  const navigateAfterPost = (next: BoardLocation) => {
    if (
      mounted.current &&
      currentLocation.current === location &&
      pendingAgent.current === null
    ) {
      navigate(next);
    }
  };
  useImperativeHandle(navigationRef, () => navigate, [navigate]);
  const openMessage = (
    message: Pick<MessageView, "id" | "channel"> & {
      re?: string | null;
      target?: string;
    }
  ) => {
    navigate({
      ...(searchOpen
        ? { view: "channel" as const, channel: message.channel }
        : location),
      thread: message.re ?? message.id,
      message:
        message.target ??
        (message.re === null || message.re === undefined
          ? undefined
          : message.id),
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
      changeLocation(
        boardLocation(path, new URLSearchParams(window.location.search))
      );
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
    };
  }, [changeLocation, installed]);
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
        navigate({
          ...location,
          thread: undefined,
          message: undefined,
          item: undefined,
        });
      }
    };
    // Handle app search before a containing preview forwards unclaimed shortcuts.
    const onSearch = (event: KeyboardEvent) => {
      if (
        !event.defaultPrevented &&
        !event.isComposing &&
        !event.repeat &&
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "k"
      ) {
        event.preventDefault();
        setSearchOpen(false);
        setJump(false);
        if (!hasSearch || event.shiftKey) {
          setJump(true);
        } else {
          setSearchOpen(true);
        }
      }
    };
    document.addEventListener("keydown", onSearch, true);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onSearch, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [hasSearch, location, navigate]);
  return (
    <SidebarProvider className={sidebarLayout(menu)} data-testid="board">
      {live.subscribe && userId !== undefined && data.me && (
        <BoardLiveEvents
          workspaceId={liveScope(menu)}
          subscribe={live.subscribe}
          userId={userId}
          actor={data.me.actor}
          loadThread={board.thread}
          messageHref={messageHref}
        />
      )}
      <BoardSidebar
        menu={menu}
        board={board}
        refresh={refresh}
        onDetails={setDetailsPath}
        name={name}
        account={{
          ...account,
          onSignOut: () => {
            clearBoardDrafts();
            account.onSignOut();
          },
        }}
        count={data.openTasks}
        moreTasks={data.moreTasks}
        onJump={() => {
          setJump(true);
        }}
        channels={data.channels}
        members={members}
        onOpenSettings={onOpenSettings}
        unread={data.unread}
        hasScheduledMessages={data.hasScheduledMessages}
        location={location}
        navigate={navigate}
        beginAgentNavigation={beginAgentNavigation}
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
      <BoardDrafts
        key={data.me?.actor}
        actor={installed ? draftActor(data.me?.actor, menu) : undefined}
      >
        <SidebarInset className="min-h-0 min-w-0">
          <div className="bg-background flex h-full min-h-0 min-w-0 overflow-hidden">
            <BoardContent
              onDetails={setDetailsPath}
              board={board}
              location={location}
              data={data}
              navigate={navigate}
              navigateAfterPost={navigateAfterPost}
              live={live.connected}
              onOpen={openMessage}
              refresh={refresh}
              access={access}
            />
            {location.thread !== undefined && (
              <BoardThread
                key={location.thread}
                id={location.thread}
                location={location}
                navigate={navigate}
                link={installed ? boardHref(location) : undefined}
                board={board}
                me={data.me}
                access={access}
                refresh={refresh}
                onClose={() => {
                  navigate({
                    ...location,
                    thread: undefined,
                    message: undefined,
                    item: undefined,
                  });
                }}
              />
            )}
          </div>
        </SidebarInset>
      </BoardDrafts>
      {jump && (
        <Jump
          channels={data.channels}
          navigate={navigate}
          close={() => {
            setJump(false);
          }}
        />
      )}
      {hasSearch && searchOpen && (
        <ThreadSearch
          channelPrefix={channelPrefix}
          // Both the SDK query and the result text depend on the directory.
          // A search started during sign-in must refresh once handles arrive.
          queryRoot={[
            ...queryRoot,
            "search",
            data.me?.actor ?? "",
            JSON.stringify(members),
          ]}
          {...searchReaders(board, members)}
          shortcuts={destinations(data.channels).map(
            ({ id, title, location: destination }) => ({
              id,
              title,
              open: () => {
                navigate(destination);
              },
            })
          )}
          channels={data.channels.map(({ path, details }) => ({
            path,
            label: channelLabel(path, details),
          }))}
          selected={data.channel}
          onSelect={openMessage}
          onClose={() => {
            setSearchOpen(false);
          }}
        />
      )}
      {detailsChannel && (
        <ChannelDetails
          key={detailsChannel.path}
          channel={detailsChannel}
          board={board}
          onClose={() => {
            setDetailsPath(undefined);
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

export const Board = ({ fixture, directUploads, ...props }: BoardProps) => {
  // Installed Boards own their client. Preview scenes share their fixture client.
  // oxlint-disable-next-line react/hook-use-state
  const [board] = useState(
    () =>
      fixture ??
      makeBoardClient({
        directUploads,
        capabilities: props.menu?.active.capabilities,
        authorLabels: props.menu?.active.authorLabels,
      })
  );
  return (
    <BoardQueryProvider>
      <BoardPanel {...props} board={board} installed={fixture === undefined} />
    </BoardQueryProvider>
  );
};
