"use client";

import { useInfiniteQuery, useQueries, useQuery } from "@tanstack/react-query";
import type { ChannelView, ThreadSummaryView } from "@vercel/board";
import type { BoardLocation } from "./board-location";
import { boardTaskPageSize } from "./board-client";
import type { FactoryBoardClient } from "./board-client";
import { channelPage, channelPageSize } from "./channel-page";
import type { ChannelCursor } from "./channel-page";

export const queryRoot = ["factory-board"] as const;
const pollMs = 15_000;

const activeThreads = (entries: ThreadSummaryView[]) =>
  entries
    .toSorted(
      (a, b) => (b.last ?? b.message).version - (a.last ?? a.message).version
    )
    .slice(0, 35);

const activeChannels = (channels: ChannelView[]) =>
  channels
    .toSorted((a, b) => (b.lastIndex ?? 0) - (a.lastIndex ?? 0))
    .slice(0, 8);

const uniqueThreads = (summaries: ThreadSummaryView[]) => [
  ...new Map(
    summaries.map((summary) => [summary.message.id, summary])
  ).values(),
];

const useChannelThreads = (
  board: FactoryBoardClient,
  channel: string | undefined,
  enabled: boolean
) =>
  useInfiniteQuery({
    queryKey: [...queryRoot, "channel", channel],
    queryFn: async ({
      signal,
      pageParam,
    }: {
      signal: AbortSignal;
      pageParam: ChannelCursor | null;
    }) =>
      await channelPage(
        async (before) =>
          // Look one post ahead so a managed page usually needs just one read.
          await board.threads(
            { channel: channel ?? "", before, limit: channelPageSize + 1 },
            signal
          ),
        pageParam
      ),
    initialPageParam: null,
    getNextPageParam: (page) => page.older,
    enabled: enabled && channel !== undefined,
    refetchInterval: pollMs,
  });

const useBoardActivity = (
  board: FactoryBoardClient,
  channels: ChannelView[],
  enabled: boolean
) => {
  const recentChannels = enabled ? activeChannels(channels) : [];
  return useQueries({
    queries: recentChannels.map(({ path }) => ({
      queryKey: [...queryRoot, "activity", path],
      queryFn: async ({ signal }: { signal: AbortSignal }) =>
        await board.threads({ channel: path }, signal),
      refetchInterval: pollMs,
    })),
  });
};

export const useBoardTasks = (
  board: FactoryBoardClient,
  state: string,
  enabled = true
) =>
  useInfiniteQuery({
    queryKey: [...queryRoot, "tasks", state],
    queryFn: async ({ pageParam, signal }) =>
      await board.tasks(state, pageParam, signal),
    initialPageParam: "",
    getNextPageParam: (page, _pages, after) =>
      page.tasks.length === boardTaskPageSize && page.cursor !== after
        ? page.cursor
        : null,
    enabled,
    refetchInterval: pollMs,
  });

const useInbox = (board: FactoryBoardClient) => {
  const inbox = useInfiniteQuery({
    queryKey: [...queryRoot, "inbox"],
    queryFn: async ({ pageParam, signal }) =>
      await board.inbox(pageParam, signal),
    initialPageParam: "",
    getNextPageParam: (page) => page.older,
    refetchInterval: pollMs,
  });
  return {
    unread: inbox.data?.pages[0]?.unread ?? 0,
    items: inbox.data?.pages.flatMap((page) => page.items) ?? [],
    error: inbox.error,
    isPending: inbox.isPending,
    more: inbox.hasNextPage
      ? { fetch: inbox.fetchNextPage, pending: inbox.isFetchingNextPage }
      : undefined,
  };
};

export const useBoardView = (
  board: FactoryBoardClient,
  location: BoardLocation,
  tasksState: string
) => {
  const me = useQuery({
    queryKey: [...queryRoot, "me"],
    queryFn: async ({ signal }) => await board.me(signal),
  });
  const channelList = useQuery({
    queryKey: [...queryRoot, "channels"],
    queryFn: async ({ signal }) => await board.channels(signal),
    refetchInterval: pollMs,
  });
  const channels = channelList.data ?? [];
  const channel = location.channel ?? channels[0]?.path;
  const { view } = location;
  const threads = useChannelThreads(board, channel, view === "channel");
  const tasks = useBoardTasks(board, tasksState, view === "tasks");
  const activity = useBoardActivity(board, channels, view === "activity");
  const inbox = useInbox(board);
  const statusError = me.error ?? channelList.error;
  const channelLoading = channelList.isPending;
  const base = {
    items: undefined,
    unread: inbox.unread,
    me: me.data,
    channels,
    channel,
    channelLoading,
  };
  const status = (error: Error | null | undefined, isPending: boolean) => ({
    error: statusError ?? error,
    loading: channelLoading || isPending,
  });
  switch (view) {
    case "inbox": {
      return {
        ...base,
        items: inbox.items,
        summaries: [],
        ...status(inbox.error, inbox.isPending),
        more: inbox.more,
      };
    }
    case "tasks": {
      return {
        ...base,
        summaries: uniqueThreads(
          tasks.data?.pages.flatMap((page) => page.tasks) ?? []
        ),
        ...status(tasks.error, tasks.isPending),
        more: tasks.hasNextPage
          ? {
              fetch: tasks.fetchNextPage,
              pending: tasks.isFetchingNextPage,
            }
          : undefined,
      };
    }
    case "channel": {
      const summaries =
        threads.data?.pages.toReversed().flatMap((page) => page.threads) ?? [];
      return {
        ...base,
        summaries: uniqueThreads(summaries),
        ...status(threads.error, channel !== undefined && threads.isPending),
        more: threads.hasNextPage
          ? {
              fetch: threads.fetchNextPage,
              pending: threads.isFetchingNextPage,
            }
          : undefined,
      };
    }
    case "activity": {
      return {
        ...base,
        summaries: activeThreads(
          activity.flatMap((query) => query.data?.threads ?? [])
        ),
        ...status(
          activity.find((entry) => entry.isError)?.error,
          activity.some((query) => query.isPending)
        ),
        more: undefined,
      };
    }
    default: {
      throw new Error("Unknown Factory Board view.");
    }
  }
};

export const useBoardThread = (board: FactoryBoardClient, id: string) =>
  useQuery({
    queryKey: [...queryRoot, "thread", id],
    queryFn: async ({ signal }) => await board.thread(id, signal),
    refetchInterval: pollMs,
  });

export const useBoardMembers = (board: FactoryBoardClient) => {
  const members = useQuery({
    queryKey: [...queryRoot, "members"],
    queryFn: async ({ signal }) => await board.members(signal),
    staleTime: 60_000,
  });
  return members.data ?? [];
};
