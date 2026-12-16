"use client";

import { LoaderCircle, MessageSquare, X } from "lucide-react";
import type { ComponentType } from "react";
import React, { useCallback, useRef } from "react";

import { Button } from "@/components/ui/button";
import {
  CommandGroup,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert";
import { Empty, EmptyDescription } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import type { SearchResult } from "./use-search";
import { SearchCommand } from "@/chatjs/ui/search/search-command";

const highlightedExcerpt = (
  excerpt: string
): (React.JSX.Element | string)[] => {
  let previousEnd = 0;
  const parts = [...excerpt.matchAll(/⟦[^⟧]*⟧/gu)].flatMap(
    (match: readonly string[] & Readonly<{ index: number }>) => {
      const start = match.index;
      const before = excerpt.slice(previousEnd, start);
      previousEnd = start + match[0].length;
      const mark = (
        <mark
          className="text-foreground bg-transparent font-medium"
          key={start}
        >
          {match[0].slice(1, -1)}
        </mark>
      );
      if (before.length > 0) {
        return [before, mark];
      }
      return [mark];
    }
  );
  if (previousEnd < excerpt.length) {
    parts.push(excerpt.slice(previousEnd));
  }
  return parts;
};

export const SearchResultsView = <Result extends SearchResult>({
  query,
  inputLabel,
  placeholder,
  autoFocus = false,
  onQueryChange,
  onClose,
  searching,
  pending,
  error,
  errorMessage,
  items,
  isSearch,
  onSelect,
  onRetry,
  pagination,
  emptyMessage,
  surface = "chats",
  icons,
}: {
  readonly surface?: string;
  readonly icons?: Partial<
    Record<
      "spinner" | "result" | "close",
      ComponentType<{ className?: string }>
    >
  >;
  readonly query: string;
  readonly inputLabel?: string;
  readonly placeholder?: string;
  readonly autoFocus?: boolean;
  readonly onQueryChange: (query: string) => void;
  readonly onClose: () => void;
  readonly searching: boolean;
  readonly pending: boolean;
  readonly error: boolean;
  readonly errorMessage?: string;
  readonly items: readonly Result[];
  readonly isSearch: boolean;
  readonly onSelect: (item: Result) => void;
  readonly onRetry: () => void;
  readonly pagination?: {
    readonly loading: boolean;
    readonly disabled: boolean;
    readonly label?: string;
    readonly onLoadMore: () => void;
  };
  readonly emptyMessage?: string;
}): React.JSX.Element => {
  const Spinner = icons?.spinner ?? LoaderCircle;
  const ResultIcon = icons?.result ?? MessageSquare;
  const CloseIcon = icons?.close ?? X;
  const inputRef = useRef<HTMLInputElement>(null);
  const attachInput = useCallback(
    (input: HTMLInputElement | null): (() => void) | undefined => {
      inputRef.current = input;
      if (input === null || !autoFocus) {
        return undefined;
      }
      const frame = requestAnimationFrame(() => {
        input.focus();
      });
      return () => {
        cancelAnimationFrame(frame);
      };
    },
    [autoFocus]
  );
  const renderContents = (input: React.JSX.Element): React.JSX.Element => (
    <>
      <div className="flex items-center pe-2 *:data-[slot=command-input-wrapper]:min-w-0 *:data-[slot=command-input-wrapper]:flex-1">
        {input}
        <div className="text-muted-foreground flex shrink-0 items-center gap-1">
          {searching && (
            <Spinner
              aria-hidden="true"
              className="pointer-events-none mx-1 size-4 animate-spin"
            />
          )}
          {query.length > 0 && (
            <>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  onQueryChange("");
                  inputRef.current?.focus();
                }}
              >
                Clear
              </Button>
              <span aria-hidden="true" className="bg-border mx-1 h-5 w-px" />
            </>
          )}
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Close search"
            onClick={onClose}
          >
            <CloseIcon />
          </Button>
        </div>
      </div>
      <output className="sr-only" aria-live="polite">
        {searching ? "Searching…" : ""}
      </output>
      <CommandList
        className="h-[300px] max-h-[50dvh]"
        aria-busy={searching || pending}
      >
        {pending && (
          <output aria-label={`Loading ${surface}`} className="block p-1">
            <div aria-hidden="true">
              <div className="flex h-8 items-center px-2">
                <Skeleton className="bg-foreground/10 h-3 w-20" />
              </div>
              {["w-40", "w-56", "w-32", "w-48", "w-36", "w-44"].map(
                (width): React.JSX.Element => (
                  <div
                    className="flex h-11 items-center gap-3 px-2"
                    key={width}
                  >
                    <Skeleton className="bg-foreground/10 size-4 shrink-0" />
                    <Skeleton
                      className={`bg-foreground/10 h-4 max-w-[75%] ${width}`}
                    />
                  </div>
                )
              )}
            </div>
          </output>
        )}
        {error && (
          <Alert variant="destructive">
            <AlertDescription>
              {errorMessage ?? `Could not search ${surface}.`}
            </AlertDescription>
            <AlertAction>
              <Button variant="ghost" size="sm" onClick={onRetry}>
                Retry
              </Button>
            </AlertAction>
          </Alert>
        )}
        {!pending && !error && !searching && items.length === 0 && (
          <Empty className="p-4">
            <EmptyDescription>
              {emptyMessage ??
                (isSearch
                  ? `No ${surface} found. Try different words.`
                  : `Your recent ${surface} will appear here.`)}
            </EmptyDescription>
          </Empty>
        )}
        {items.length > 0 && (
          <CommandGroup
            heading={isSearch ? "Best matches" : `Recent ${surface}`}
          >
            {items.map((item): React.JSX.Element => (
              <CommandItem
                className="cursor-pointer items-start gap-3 px-2 py-3"
                key={item.id}
                value={item.id}
                onSelect={() => {
                  onSelect(item);
                }}
              >
                <ResultIcon className="text-muted-foreground mt-0.5 size-4 shrink-0" />
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="truncate font-medium">{item.title}</span>
                  {item.excerpt !== undefined && item.excerpt !== "" && (
                    <span className="text-muted-foreground line-clamp-2 text-xs leading-relaxed">
                      {highlightedExcerpt(item.excerpt)}
                    </span>
                  )}
                </div>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {pagination && (
          <Button
            variant="ghost"
            disabled={pagination.disabled}
            onClick={() => {
              pagination.onLoadMore();
            }}
          >
            {pagination.loading
              ? "Loading…"
              : (pagination.label ?? `Load more ${surface}`)}
          </Button>
        )}
      </CommandList>
    </>
  );
  return (
    <SearchCommand
      inputRef={autoFocus ? attachInput : inputRef}
      placeholder={placeholder}
      inputLabel={
        inputLabel ??
        (surface === "chats" ? "Search conversations" : `Search ${surface}`)
      }
      query={query}
      onQueryChange={onQueryChange}
      onClose={onClose}
    >
      {renderContents}
    </SearchCommand>
  );
};
