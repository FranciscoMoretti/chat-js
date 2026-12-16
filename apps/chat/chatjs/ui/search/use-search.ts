"use client";

import type { QueryKey } from "@tanstack/react-query";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useDebouncedSearch } from "./use-debounced-search";

export interface SearchResult {
  readonly id: string;
  readonly title: string;
  readonly excerpt?: string;
}

export interface SearchRequest<Cursor> {
  readonly query: string;
  readonly cursor?: Cursor;
  readonly signal: AbortSignal;
}

export interface SearchPage<Item, Cursor> {
  readonly items: readonly Item[];
  readonly nextCursor?: Cursor | null;
}

export type SearchFn<Item, Cursor> = (
  request: SearchRequest<Cursor>
) => Promise<SearchPage<Item, Cursor>>;

export interface SearchSource<Item, Cursor, RecentCursor = never> {
  /** Start with the app’s invalidation key, then include boundaries such as the owner. */
  readonly scope: QueryKey;
  readonly search: SearchFn<Item, Cursor>;
  readonly recent?: SearchFn<Item, RecentCursor>;
  readonly enabled?: boolean;
}

const distinctResults = <Item extends SearchResult>(
  pages: readonly { readonly items: readonly Item[] }[]
) => {
  const items: Item[] = [];
  const seen = new Set<string>();
  for (const page of pages) {
    for (const item of page.items) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        items.push(item);
      }
    }
  }
  return items;
};

export const useSearch = <
  Item extends SearchResult,
  Cursor,
  RecentCursor = never,
>({
  scope,
  search,
  recent,
  enabled = true,
}: SearchSource<Item, Cursor, RecentCursor>) => {
  const [query, setQuery] = useState("");
  const text = query.trim();
  const debounced = useDebouncedSearch(text);
  const isSearch = text.length > 0;
  const changing = text !== debounced;
  const idle = !enabled || (!isSearch && !recent);
  // One observer switches keys immediately, even during debounce. Reading
  // signal lets TanStack cancel a request when its last observer leaves.
  const initialPageParam: { search?: Cursor; recent?: RecentCursor } = {};
  const active = useInfiniteQuery({
    queryKey: [...scope, "search", text],
    enabled: !idle && !changing,
    initialPageParam,
    queryFn: async ({ pageParam, signal }) => {
      if (isSearch) {
        const page = await search({
          query: text,
          cursor: pageParam.search,
          signal,
        });
        return {
          items: page.items,
          next:
            page.nextCursor === null || page.nextCursor === undefined
              ? undefined
              : { search: page.nextCursor },
        };
      }
      if (!recent) {
        throw new Error("Missing recent search source");
      }
      const page = await recent({
        query: text,
        cursor: pageParam.recent,
        signal,
      });
      return {
        items: page.items,
        next:
          page.nextCursor === null || page.nextCursor === undefined
            ? undefined
            : { recent: page.nextCursor },
      };
    },
    getNextPageParam: (page) => page.next,
    refetchOnWindowFocus: false,
    staleTime: 0,
  });
  const failed = !idle && !changing && active.isError;
  const waiting =
    !idle &&
    !failed &&
    (changing ||
      active.isPending ||
      (active.isFetching && !active.isFetchingNextPage));
  const ready = !idle && !waiting && !failed;
  const items = ready ? distinctResults(active.data?.pages ?? []) : [];
  return {
    query,
    onQueryChange: setQuery,
    items,
    isSearch,
    searching: waiting,
    pending: waiting,
    error: failed,
    onRetry: () => {
      void active.refetch();
    },
    pagination:
      ready && active.hasNextPage
        ? {
            loading: active.isFetchingNextPage,
            disabled: active.isFetching,
            onLoadMore: () => {
              void active.fetchNextPage({ cancelRefetch: false });
            },
          }
        : undefined,
  };
};
