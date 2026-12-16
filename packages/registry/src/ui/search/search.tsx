"use client";

import type { ComponentProps, ReactNode } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { SearchResultsView } from "./search-results-view";
import { useSearch } from "./use-search";
import type { SearchResult, SearchSource } from "./use-search";

type SearchProps<
  Item extends SearchResult,
  Cursor,
  RecentCursor,
> = SearchSource<Item, Cursor, RecentCursor> &
  Pick<
    ComponentProps<typeof SearchResultsView>,
    "onClose" | "inputLabel" | "placeholder" | "autoFocus" | "surface" | "icons"
  > & {
    readonly onSelect: (item: Item) => void;
    readonly emptyMessage?: string;
    readonly idleMessage?: string;
    readonly moreLabel?: string;
  };

export const SearchPanel = <
  Item extends SearchResult,
  Cursor,
  RecentCursor = never,
>({
  scope,
  search,
  recent,
  enabled,
  moreLabel,
  emptyMessage,
  idleMessage,
  ...view
}: SearchProps<Item, Cursor, RecentCursor>) => {
  const state = useSearch({ scope, search, recent, enabled });
  return (
    <SearchResultsView
      {...view}
      {...state}
      emptyMessage={
        state.isSearch && enabled !== false ? emptyMessage : idleMessage
      }
      pagination={state.pagination && { ...state.pagination, label: moreLabel }}
    />
  );
};

/** Mount while open. Use SearchPanel directly inside an existing dialog or page. */
export const Search = <
  Item extends SearchResult,
  Cursor,
  RecentCursor = never,
>({
  title,
  filters,
  ...props
}: SearchProps<Item, Cursor, RecentCursor> & {
  readonly title: string;
  readonly filters?: ReactNode;
}) => (
  <Dialog
    open
    onOpenChange={(open) => {
      if (!open) {
        props.onClose();
      }
    }}
  >
    <DialogContent showCloseButton={false}>
      <DialogTitle>{title}</DialogTitle>
      {filters}
      <SearchPanel autoFocus {...props} />
    </DialogContent>
  </Dialog>
);
