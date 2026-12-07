"use client";

import {
  LoaderCircle,
  MessageSquare,
  SearchIcon,
  X,
} from "@/components/app-icons";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { SearchResultsView } from "@/chatjs/ui/search/search-results-view";
import { useDebouncedSearch } from "@/chatjs/ui/search/use-debounced-search";

const searchIcons = { spinner: LoaderCircle, result: MessageSquare, close: X };

type BoardSearchLoader = (
  query: string,
  signal: AbortSignal
) => Promise<{ id: string; target: string; title: string; excerpt: string }[]>;

const SearchResults = ({
  load,
  close,
  select,
}: {
  readonly load: BoardSearchLoader;
  readonly close: () => void;
  readonly select: (target: string) => void;
}) => {
  const [query, setQuery] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    attempt: number;
    query: string;
    items: Awaited<ReturnType<BoardSearchLoader>> | null;
  }>();
  const search = useDebouncedSearch(query);
  useEffect(() => {
    const abort = new AbortController();
    const request = async () => {
      let items: Awaited<ReturnType<BoardSearchLoader>> | null;
      try {
        items = await load(search, abort.signal);
      } catch {
        items = null;
      }
      if (!abort.signal.aborted) {
        setResult({ attempt, query: search, items });
      }
    };
    void request();
    return () => {
      abort.abort();
    };
  }, [attempt, search, load]);
  const waiting =
    search !== query.trim() ||
    result?.query !== search ||
    result.attempt !== attempt;
  return (
    <SearchResultsView
      query={query}
      onQueryChange={setQuery}
      onClose={close}
      searching={waiting && Boolean(query)}
      pending={waiting && !query}
      error={!waiting && result?.items === null}
      items={waiting ? [] : (result?.items ?? [])}
      isSearch={Boolean(query.trim())}
      onSelect={({ target }) => {
        select(target);
      }}
      onRetry={() => {
        setAttempt((current) => current + 1);
      }}
      surface="threads"
      icons={searchIcons}
    />
  );
};

export const BoardSearch = ({
  enabled,
  load,
  openThread,
  children,
}: {
  readonly enabled: boolean;
  readonly load: BoardSearchLoader;
  readonly openThread: (target: string) => void;
  readonly children: (trigger: ReactNode) => ReactNode;
}) => {
  const [open, setOpen] = useState(false);
  if (!enabled && open) {
    setOpen(false);
  }
  useEffect((): (() => void) | undefined => {
    if (!enabled) {
      return undefined;
    }
    const shortcut = (event: KeyboardEvent) => {
      if (
        !event.defaultPrevented &&
        !event.isComposing &&
        !event.repeat &&
        event.key.toLowerCase() === "k" &&
        (event.metaKey || event.ctrlKey)
      ) {
        event.preventDefault();
        setOpen((current) => !current);
      }
    };
    // Capture this before an embedded host can forward the shortcut.
    window.addEventListener("keydown", shortcut, true);
    return () => {
      window.removeEventListener("keydown", shortcut, true);
    };
  }, [enabled]);
  const close = () => {
    setOpen(false);
  };
  const trigger = enabled ? (
    <DialogTrigger
      className="board-search-trigger"
      aria-keyshortcuts="Meta+K Control+K"
    >
      <SearchIcon size={16} aria-hidden="true" />
      <span>Search threads</span>
      <kbd aria-hidden="true">
        {navigator.platform.includes("Mac") ? "⌘K" : "Ctrl+K"}
      </kbd>
    </DialogTrigger>
  ) : null;
  return (
    <Dialog open={enabled && open} onOpenChange={setOpen}>
      {children(trigger)}
      <DialogContent className="overflow-hidden p-0" showCloseButton={false}>
        <DialogTitle className="sr-only">Search Board threads</DialogTitle>
        {enabled && open && (
          <SearchResults
            load={load}
            close={close}
            select={(target) => {
              close();
              openThread(target);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
};
