"use client";

import { hasText } from "@/components/text-value";

import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { SearchIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import React, { useEffect, useState, useSyncExternalStore } from "react";
import type { JSX as ReactJSX } from "react";

import {
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useSidebar } from "@/components/ui/sidebar";
import { SearchSurface } from "@/chatjs/plugins/search/search-surface";
import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";
import { useTRPC } from "@/trpc/react";

import { SearchResultsView } from "@/chatjs/ui/search/search-results-view";
import { useDebouncedSearch } from "@/chatjs/ui/search/use-debounced-search";

const SearchResults = ({
  onSelect,
  onClose,
  ownerId,
}: {
  readonly onSelect: (id: string) => void;
  readonly onClose: () => void;
  readonly ownerId: string;
}): ReactJSX.Element => {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [query, setQuery] = useState("");
  const search = useDebouncedSearch(query);
  const history = useInfiniteQuery(
    trpc.eve.list.infiniteQueryOptions(
      { ownerScope: ownerId },
      {
        enabled: !query.trim(),
        getNextPageParam: (page: {
          readonly nextCursor: {
            readonly isPinned: boolean;
            readonly updatedAt: string;
            readonly id: string;
          } | null;
        }) => page.nextCursor,
        refetchOnWindowFocus: false,
        staleTime: 0,
      }
    )
  );
  const results = useInfiniteQuery(
    trpc.search.query.infiniteQueryOptions(
      { ownerScope: ownerId, search },
      {
        enabled: Boolean(search) && search === query.trim(),
        getNextPageParam: (page: {
          readonly nextCursor: {
            readonly rank: number;
            readonly updatedAt: string;
            readonly id: string;
          } | null;
        }) => page.nextCursor,
        refetchOnWindowFocus: false,
        staleTime: 0,
        trpc: { abortOnUnmount: true },
      }
    )
  );
  const isSearch = Boolean(query.trim());
  const active = isSearch ? results : history;
  const changingQuery = query.trim() !== search;
  const waiting =
    changingQuery ||
    active.isPending ||
    (active.isFetching && !active.isFetchingNextPage);
  const failed = !changingQuery && active.isError;
  const recentItems =
    history.data?.pages
      .flatMap(
        (
          page: ReadonlyNativeSurface<
            NonNullable<typeof history.data>["pages"][number]
          >
        ) => page.items
      )
      .filter(
        (item: {
          readonly state: "creating" | "bound" | "uncertain" | "deleting";
        }) => item.state === "bound"
      )
      .map(
        (
          item: ReadonlyNativeSurface<
            NonNullable<typeof history.data>["pages"][number]["items"][number]
          >
        ) => ({
          ...item,
          branchId: item.branchId ?? item.id,
          excerpt: "",
        })
      ) ?? [];
  const matchedItems =
    results.data?.pages.flatMap(
      (
        page: ReadonlyNativeSurface<
          NonNullable<typeof results.data>["pages"][number]
        >
      ) => page.items
    ) ?? [];
  const currentItems = isSearch ? matchedItems : recentItems;
  const items = waiting || failed ? [] : currentItems;
  const seen = new Set<string>();
  const distinct = items.filter((item: { readonly id: string }) => {
    if (seen.has(item.id)) {
      return false;
    }
    seen.add(item.id);
    return true;
  });
  return (
    <SearchResultsView
      onClose={onClose}
      query={query}
      onQueryChange={(value) => {
        if (value.trim() !== query.trim()) {
          // Cancel immediately, not after the debounce: an old response must
          // never publish while the user is already typing a different query.
          void queryClient.cancelQueries({
            exact: true,
            queryKey: trpc.search.query.infiniteQueryKey({
              ownerScope: ownerId,
              search,
            }),
          });
        }
        setQuery(value);
      }}
      searching={waiting}
      pending={waiting && !failed}
      error={failed}
      items={distinct}
      isSearch={isSearch}
      onSelect={({ branchId }) => {
        onSelect(branchId);
      }}

      onRetry={() => {
        void active.refetch();
      }}
      pagination={
        !waiting && !failed && active.hasNextPage
          ? {
              loading: active.isFetchingNextPage,
              disabled: active.isFetching || changingQuery,
              onLoadMore: () => {
                void active.fetchNextPage();
              },
            }
          : undefined
      }
    />
  );
};

const searchShortcut = () => {
  if (navigator.platform.toUpperCase().includes("MAC")) {
    return "Cmd+K";
  }
  return "Ctrl+K";
};

const unsubscribePlatform = (): null => null;
const subscribePlatform = () => unsubscribePlatform;

const serverShortcut = (): string => "Ctrl+K";

export const EveSearchChats = ({
  ownerId,
  onChatSelect,
}: {
  readonly ownerId?: string;
  readonly onChatSelect?: (id: string) => void;
}): ReactJSX.Element => {
  const shortcut = useSyncExternalStore(
    subscribePlatform,
    searchShortcut,
    serverShortcut
  );
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const { setOpenMobile } = useSidebar();
  useEffect(() => {
    const down = (
      event: Readonly<
        Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "preventDefault">
      >
    ): void => {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setOpen((value) => !value);
      }
    };
    document.addEventListener("keydown", down, true);
    return (): void => {
      document.removeEventListener("keydown", down, true);
    };
  }, []);
  return (
    <SearchSurface
      open={open}
      onOpenChange={setOpen}
      trigger={
        <>
          <SearchIcon className="size-4" />
          <span>Search chats</span>
          <span className="text-muted-foreground ml-auto text-xs">
            {shortcut}
          </span>
        </>
      }
    >
      <DialogContent
        className="overflow-hidden p-0 max-md:z-[51]"
        showCloseButton={!hasText(ownerId)}
      >
        <DialogHeader className="sr-only">
          <DialogTitle>Search chats</DialogTitle>
          <DialogDescription>
            Search your conversation history.
          </DialogDescription>
        </DialogHeader>
        {open && !hasText(ownerId) && (
          <p className="text-muted-foreground p-4 text-sm">
            Start a chat to see your conversation history.
          </p>
        )}
        {open && hasText(ownerId) && (
          <SearchResults
            key={ownerId}
            ownerId={ownerId}
            onClose={() => {
              setOpen(false);
            }}
            onSelect={(id) => {
              setOpen(false);
              setOpenMobile(false);
              if (onChatSelect) {
                onChatSelect(id);
              } else {
                router.push(`/chat/${id}`);
              }
            }}
          />
        )}
      </DialogContent>
    </SearchSurface>
  );
};
