"use client";

import { useDeferredValue, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { SearchResultsView } from "@/chatjs/ui/search/search-results-view";
import { LoaderCircle, MessageSquare, X } from "@/components/app-icons";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

type SearchTarget = Readonly<{ id: string; channel: string }>;

export interface BoardSearchProps {
  readonly channels: readonly { readonly path: string }[];
  readonly selected?: string;
  readonly loadThreads: (
    query: Readonly<{ channel: string; text: string; before?: string }>,
    signal: AbortSignal
  ) => Promise<{
    readonly threads: readonly {
      readonly message: SearchTarget & { readonly text: string };
    }[];
    readonly older?: string | null;
  }>;
  readonly onClose: () => void;
  readonly onSelect: (message: SearchTarget) => void;
}

const icons = { spinner: LoaderCircle, result: MessageSquare, close: X };

export const BoardSearch = ({
  channels,
  selected,
  loadThreads,
  onClose,
  onSelect,
}: BoardSearchProps) => {
  const [chosenChannel, setChosenChannel] = useState<string>();
  const channel = chosenChannel ?? selected ?? channels[0]?.path ?? "";
  const [query, setQuery] = useState("");
  const input = query.trim();
  const text = useDeferredValue(input);
  const enabled = Boolean(text && channel);
  const result = useInfiniteQuery({
    queryKey: ["factory-board", "search", channel, text],
    queryFn: async ({
      signal,
      pageParam: before,
    }: Readonly<{ signal: AbortSignal; pageParam: string | undefined }>) =>
      await loadThreads({ channel, text, before }, signal),
    initialPageParam: undefined,
    getNextPageParam: (page) => page.older ?? undefined,
    enabled,
  });
  const waiting = text !== input || (enabled && result.isPending);
  const items = waiting
    ? []
    : (result.data?.pages.flatMap(({ threads }) =>
        threads.map(({ message }) => ({
          id: message.id,
          channel: message.channel,
          title: message.text.split("\n")[0].replaceAll("**", ""),
          excerpt: "",
        }))
      ) ?? []);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <DialogContent showCloseButton={false}>
        <DialogTitle>Search Board</DialogTitle>
        <label className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">Channel</span>
          <select
            value={channel}
            onChange={(event) => {
              setChosenChannel(event.target.value);
            }}
            className="bg-background rounded-md border px-2 py-1"
          >
            {channels.map(({ path }) => (
              <option value={path} key={path}>
                #{path.split("/").at(-1)}
              </option>
            ))}
          </select>
        </label>
        <SearchResultsView
          query={query}
          inputLabel="Search Board messages"
          autoFocus
          onQueryChange={setQuery}
          onClose={onClose}
          searching={Boolean(input) && waiting}
          pending={Boolean(input) && waiting}
          error={!waiting && enabled && result.isError}
          errorMessage={result.error?.message}
          isSearch={enabled}
          items={items}
          onSelect={onSelect}
          onRetry={() => {
            void result.refetch();
          }}
          pagination={
            !waiting && result.hasNextPage
              ? {
                  loading: result.isFetchingNextPage,
                  disabled: result.isFetchingNextPage,
                  label: "Search older threads",
                  onLoadMore: () => {
                    void result.fetchNextPage();
                  },
                }
              : undefined
          }
          emptyMessage={
            enabled
              ? "No matching messages on these pages."
              : "Search messages in the selected channel."
          }
          surface="threads"
          icons={icons}
        />
      </DialogContent>
    </Dialog>
  );
};
