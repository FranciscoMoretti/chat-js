"use client";

import {
  startTransition,
  useCallback,
  useDeferredValue,
  useState,
} from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { SearchCommand } from "@/chatjs/plugins/search/search-command";
import { CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import type { ChannelView, MessageView } from "@vercel/board";
import type { FactoryBoardClient } from "./board-client";

export const BoardSearch = ({
  board,
  channels,
  selected,
  onClose,
  onSelect,
}: {
  board: FactoryBoardClient;
  channels: ChannelView[];
  selected?: string;
  onClose: () => void;
  onSelect: (message: MessageView) => void;
}) => {
  const [chosenChannel, setChosenChannel] = useState<string>();
  const channel = chosenChannel ?? selected ?? channels[0]?.path ?? "";
  const [query, setQuery] = useState("");
  const focusInput = useCallback((input: HTMLInputElement | null) => {
    const frame = requestAnimationFrame(() => {
      input?.focus();
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, []);
  const text = useDeferredValue(query.trim());
  const result = useInfiniteQuery({
    queryKey: ["factory-board", "search", channel, text],
    queryFn: async ({ signal, pageParam }) =>
      await board.threads({ channel, text, before: pageParam }, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.older ?? undefined,
    enabled: Boolean(text && channel),
  });
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <DialogContent>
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
        <SearchCommand
          inputRef={focusInput}
          query={query}
          onQueryChange={setQuery}
          onClose={onClose}
          inputLabel="Search Board messages"
        >
          {(input) => (
            <>
              {input}
              <CommandList>
                {result.data?.pages
                  .flatMap((page) => page.threads)
                  .map(({ message }) => (
                    <CommandItem
                      key={message.id}
                      value={message.id}
                      onSelect={() => {
                        onSelect(message);
                      }}
                    >
                      <span className="truncate">
                        {message.text.split("\n")[0].replaceAll("**", "")}
                      </span>
                    </CommandItem>
                  ))}
              </CommandList>
            </>
          )}
        </SearchCommand>
        {text && result.isPending && (
          <p className="text-muted-foreground text-sm">Searching…</p>
        )}
        {result.isError && (
          <p role="alert" className="text-destructive text-sm">
            {result.error.message}
          </p>
        )}
        {text &&
          result.isSuccess &&
          !result.data.pages.some((page) => page.threads.length) && (
            <p className="text-muted-foreground text-sm">
              No matching messages on these pages.
            </p>
          )}
        {result.hasNextPage && (
          <Button
            variant="outline"
            size="sm"
            disabled={result.isFetchingNextPage}
            onClick={() => {
              startTransition(async () => {
                await result.fetchNextPage();
              });
            }}
          >
            Search older threads
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
};
