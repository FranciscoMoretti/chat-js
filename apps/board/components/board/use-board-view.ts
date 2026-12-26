"use client";

import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import type { ThreadSummaryView } from "@vercel/board";
import type { BoardLocation } from "../../lib/board/client/location";
import { boardTaskPageSize } from "../../lib/board/client/transport";
import type { BoardClient, Filters } from "../../lib/board/client/transport";
import {
  channelPage,
  channelPageSize,
} from "../../lib/board/client/channel-page";
import { currentMessage } from "../../lib/board/client/leases";
import { useClaimClock } from "./use-claim-clock";
import { activityPage } from "../../lib/board/client/activity-page";
import type { ActivityCursor } from "../../lib/board/client/activity-page";
import type { ChannelCursor } from "../../lib/board/client/channel-page";

export const queryRoot = ["board"] as const;

const uniqueThreads = (summaries: ThreadSummaryView[]) => [
  ...new Map(
    summaries.map((summary) => [summary.message.id, summary])
  ).values(),
];

const useChannelThreads = (
  board: BoardClient,
  channel: string | undefined,
  enabled: boolean,
  filters: Filters
) =>
  useInfiniteQuery({
    queryKey: [...queryRoot, "channel", channel, filters],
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
            {
              ...filters,
              channel: channel ?? "",
              before,
              limit: channelPageSize + 1,
            },
            signal
          ),
        pageParam
      ),
    initialPageParam: null,
    getNextPageParam: (page) => page.older,
    enabled: enabled && channel !== undefined,
  });

export const useBoardTasks = (
  board: BoardClient,
  state: string,
  enabled = true,
  filters: Filters = {},
  refreshReady = false
) =>
  useInfiniteQuery({
    queryKey: [...queryRoot, "tasks", state, filters],
    // An unloaded claim can expire without a feed event.
    refetchInterval:
      refreshReady && state === "ready" && !board.preview ? 30_000 : false,
    queryFn: async ({ pageParam, signal }) =>
      await board.tasks(state, pageParam, signal, filters),
    initialPageParam: "",
    getNextPageParam: (page, _pages, after) =>
      page.tasks.length === boardTaskPageSize && page.cursor !== after
        ? page.cursor
        : null,
    enabled,
  });

const useInbox = (board: BoardClient, show = "all") => {
  const inbox = useInfiniteQuery({
    queryKey: [...queryRoot, "inbox", show],
    queryFn: async ({ pageParam, signal }) =>
      await board.inbox(pageParam, signal, show),
    initialPageParam: "",
    getNextPageParam: (page) => page.older,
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

export const usePersonalSchedules = (
  board: BoardClient,
  actor: string | undefined,
  all = false
) =>
  useQuery({
    queryKey: [...queryRoot, "personal", actor, all],
    enabled: actor !== undefined && board.capabilities.scheduling,
    queryFn: async ({ signal }) =>
      await board.personalSchedules(actor ?? "", all, signal),
    staleTime: 15_000,
  });

export const useBoardView = (
  board: BoardClient,
  location: BoardLocation,
  prefix: string
) => {
  const me = useQuery({
    queryKey: [...queryRoot, "me"],
    queryFn: async ({ signal }) => await board.me(signal),
  });
  const channelList = useQuery({
    queryKey: [...queryRoot, "channels"],
    queryFn: async ({ signal }) => await board.channels(signal),
  });
  const channels = channelList.data ?? [];
  const { view, channel, owner, for: assignee, label, from, text } = location;
  const filters = { label, from, text };
  const threads = useChannelThreads(
    board,
    channel,
    view === "channel",
    filters
  );
  const paths = channels.map((c) => c.path);
  const activity = useInfiniteQuery({
    queryKey: [...queryRoot, "activity", channel, filters, paths],
    queryFn: async ({
      pageParam,
      signal,
    }: {
      pageParam: ActivityCursor;
      signal: AbortSignal;
    }) =>
      await activityPage(
        board,
        paths,
        { ...filters, channel },
        prefix,
        pageParam,
        signal
      ),
    enabled: view === "activity" && channelList.isSuccess,
    initialPageParam: null,
    getNextPageParam: (page) => page.older,
  });
  const open = useBoardTasks(board, "open");
  const tasks = useBoardTasks(
    board,
    location.state ?? "open",
    view === "tasks",
    { owner, for: assignee, label, channel },
    open.hasNextPage
  );
  const inbox = useInbox(board, location.show);
  const schedules = usePersonalSchedules(board, me.data?.actor);
  const entries = () => {
    if (view === "tasks") {
      return tasks.data?.pages.flatMap((page) => page.tasks);
    }
    if (view === "activity") {
      return activity.data?.pages.flatMap((page) => page.threads.toReversed());
    }
    return threads.data?.pages.toReversed().flatMap((page) => page.threads);
  };
  const rows = uniqueThreads(entries() ?? []);
  const clock = useClaimClock(
    [
      ...rows.map((row) => row.message),
      ...(open.data?.pages.flatMap((page) =>
        page.tasks.map((row) => row.message)
      ) ?? []),
    ],
    board.preview
  );
  const base = {
    me: me.data,
    channels,
    channel,
    channelLoading: channelList.isPending,
    unread: inbox.unread,
    hasScheduledMessages: (schedules.data?.length ?? 0) > 0,
    openTasks: open.data?.pages.reduce((sum, p) => sum + p.tasks.length, 0),
    moreTasks: open.hasNextPage,
    summaries: [] as ThreadSummaryView[],
    items: undefined,
    more: undefined,
  };
  const status = (error: Error | null, pending: boolean) => ({
    error: me.error ?? channelList.error ?? error,
    loading: channelList.isPending || me.isPending || pending,
  });
  if (view === "inbox") {
    return {
      ...base,
      ...status(inbox.error, inbox.isPending),
      items: inbox.items,
      more: inbox.more,
    };
  }
  if (view === "missing" || view === "schedules") {
    return { ...base, ...status(null, false) };
  }
  const list = { channel: threads, activity, tasks }[view];
  return {
    ...base,
    ...status(list.error, list.isPending),
    summaries: rows
      .map((row) => ({
        ...row,
        message: currentMessage(row.message, clock),
      }))
      .filter(
        (row) =>
          view !== "tasks" ||
          location.state !== "claimed" ||
          row.message.task?.state === "claimed"
      ),
    more: list.hasNextPage
      ? { fetch: list.fetchNextPage, pending: list.isFetchingNextPage }
      : undefined,
  };
};

export const useBoardThread = (board: BoardClient, id: string) =>
  useQuery({
    queryKey: [...queryRoot, "thread", id],
    queryFn: async ({ signal }) => await board.thread(id, signal),
  });

export const useBoardMembers = (board: BoardClient) => {
  const members = useQuery({
    queryKey: [...queryRoot, "members"],
    queryFn: async ({ signal }) => await board.members(signal),
    staleTime: 60_000,
  });
  return members.data ?? [];
};
