"use client";

import { useRef, useState } from "react";
import type { ComponentProps } from "react";
import type { ThreadSearch } from "@/integrations/board/slots";
import { useSearch } from "@/chatjs/ui/search/use-search";
import { SearchCommand } from "@/chatjs/ui/search/search-command";
import {
  CircleDot,
  Clock,
  ListTodo,
  LoaderCircle,
  MessageSquare,
  X,
} from "@/components/app-icons";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  CommandGroup,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

type Props = ComponentProps<typeof ThreadSearch>;
type Message = NonNullable<Awaited<ReturnType<Props["findReply"]>>>;
interface Result {
  id: string;
  title: string;
  message: Message;
  channel: string;
  target?: string;
}

const date = new Intl.DateTimeFormat("en", {
  month: "short",
  day: "numeric",
  year: "numeric",
});
const icons = new Map([
  ["activity", MessageSquare],
  ["inbox", CircleDot],
  ["tasks", ListTodo],
  ["schedules", Clock],
]);

// Center a plain-text window on the match, even far below the first line.
// Keep the user's query literal and let React escape all message content.
const excerpt = (text: string, query: string) => {
  const needle = query.toLowerCase();
  const index = text.toLowerCase().indexOf(needle);
  const boundary = text.indexOf(" ", Math.max(0, index - 40));
  const leading =
    boundary !== -1 && boundary < index ? boundary + 1 : index - 32;
  const start = index <= 40 ? 0 : leading;
  const end = Math.max(0, index) + query.length + 96;
  const sample = text.slice(start, end).replaceAll(/\n+/gu, " · ");
  const lower = sample.toLowerCase();
  const parts = [];
  let offset = 0;
  while (needle.length > 0) {
    const hit = lower.indexOf(needle, offset);
    if (hit === -1) {
      break;
    }
    parts.push(
      sample.slice(offset, hit),
      <mark
        className="rounded-sm bg-amber-200 text-amber-950 dark:bg-amber-400/25 dark:text-amber-200"
        key={hit}
      >
        {sample.slice(hit, hit + query.length)}
      </mark>
    );
    offset = hit + query.length;
  }
  return (
    <>
      {start > 0 && "…"}
      {parts}
      {sample.slice(offset)}
      {end < text.length && "…"}
    </>
  );
};

const MessageHit = ({
  item,
  query,
  label,
}: {
  item: Result;
  query: string;
  label: string;
}) => {
  const { message, target, title } = item;
  const body = query.includes("*")
    ? message.text
    : message.text.replaceAll("**", "");
  const split = body.indexOf("\n");
  const showTitle =
    target !== undefined ||
    (split > 0 &&
      body.slice(split).toLowerCase().includes(query.toLowerCase()));
  const snippet =
    showTitle && target === undefined ? body.slice(split).trim() : body;
  const name =
    message.author?.name ??
    message.author?.handle ??
    message.by.profile ??
    "Board";
  return (
    <>
      <Avatar className="size-8 rounded-lg" aria-hidden="true">
        <AvatarImage src={message.author?.avatar ?? undefined} alt="" />
        <AvatarFallback className="rounded-lg text-xs">
          {name.slice(0, 2).toUpperCase()}
        </AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <div className="text-muted-foreground flex items-baseline gap-2 text-xs">
          <span className="text-foreground max-w-[42%] truncate text-sm font-semibold">
            {name}
          </span>
          <span className="truncate">
            {target !== undefined && "Reply in "}#{label}
          </span>
          <time className="ms-auto shrink-0" dateTime={message.createdAt}>
            {date.format(new Date(message.createdAt))}
          </time>
        </div>
        {showTitle && (
          <div className="text-muted-foreground truncate text-xs">{title}</div>
        )}
        <div className="mt-0.5 line-clamp-3 text-sm leading-5 wrap-anywhere">
          {excerpt(snippet, query)}
        </div>
      </div>
    </>
  );
};

export const BoardSearch = ({
  channels,
  selected,
  channelPrefix,
  queryRoot,
  loadThreads,
  findReply,
  shortcuts,
  onClose,
  onSelect,
}: Props) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [channel, setChannel] = useState(selected ?? channelPrefix);
  const {
    query,
    onQueryChange,
    items,
    searching,
    error,
    onRetry,
    pagination,
    isSearch,
  } = useSearch<Result, string>({
    scope: [...queryRoot, "threads", channel],
    search: async ({ query: text, cursor, signal }) => {
      const page = await loadThreads(
        { channel, text, before: cursor, limit: 12 },
        signal
      );
      return {
        items: await Promise.all(
          page.threads.toReversed().map(async (summary) => {
            const root = summary.message;
            const reply = await findReply(summary, { text }, signal);
            return {
              id: root.id,
              channel: root.channel,
              title:
                root.text.split("\n")[0].replaceAll("**", "") || "Attachment",
              message: reply ?? root,
              target: reply?.id,
            };
          })
        ),
        nextCursor: page.older,
      };
    },
  });
  const text = query.trim();
  const links = shortcuts.filter((link) =>
    link.title.toLowerCase().includes(text.toLowerCase())
  );
  const shortcutsGroup = (heading: string, channelsOnly: boolean) => {
    const matching = links.filter(
      (link) => link.title.startsWith("#") === channelsOnly
    );
    // Leave room for message hits even when many channels share a prefix.
    const group = isSearch ? matching.slice(0, 4) : matching;
    if (group.length === 0) {
      return null;
    }
    return (
      <CommandGroup heading={heading}>
        {group.map(({ id, title, open }) => {
          const Icon = icons.get(id) ?? MessageSquare;
          return (
            <CommandItem
              key={id}
              value={id}
              onSelect={open}
              className="cursor-pointer gap-3 rounded-lg! px-3 py-2"
            >
              {channelsOnly ? (
                <span
                  className="text-muted-foreground w-4 text-center"
                  aria-hidden="true"
                >
                  #
                </span>
              ) : (
                <Icon className="text-muted-foreground" />
              )}
              <span className="truncate">
                {channelsOnly ? title.slice(1) : title}
              </span>
            </CommandItem>
          );
        })}
      </CommandGroup>
    );
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="top-[12dvh] translate-y-0 grid-cols-1 gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-2xl"
      >
        <DialogTitle className="sr-only">Search Board</DialogTitle>
        <SearchCommand
          inputRef={inputRef}
          inputLabel="Search Board messages"
          placeholder="Search Board…"
          query={query}
          onQueryChange={onQueryChange}
          onClose={onClose}
        >
          {(input) => (
            <>
              <div className="flex items-center gap-1 border-b pe-1 *:data-[slot=command-input-wrapper]:flex *:data-[slot=command-input-wrapper]:min-w-0 *:data-[slot=command-input-wrapper]:flex-1 *:data-[slot=command-input-wrapper]:items-center *:data-[slot=command-input-wrapper]:p-0 **:data-[slot=input-group]:border-0 **:data-[slot=input-group]:bg-transparent **:data-[slot=input-group]:ring-0">
                {input}
                {searching && (
                  <LoaderCircle
                    aria-label="Searching"
                    className="text-muted-foreground size-4 shrink-0 animate-spin"
                  />
                )}
                {query.length > 0 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-muted-foreground px-1.5 text-xs"
                    onClick={() => {
                      onQueryChange("");
                      inputRef.current?.focus();
                    }}
                  >
                    Clear
                  </Button>
                )}
                <select
                  aria-label="Channel"
                  value={channel}
                  onChange={(event) => {
                    setChannel(event.target.value);
                    inputRef.current?.focus();
                  }}
                  className="text-muted-foreground max-w-[30%] truncate border-s bg-transparent ps-2 text-xs"
                >
                  <option value={channelPrefix}>All channels</option>
                  {channels.map(({ path, label }) => (
                    <option key={path} value={path}>
                      #{label}
                    </option>
                  ))}
                </select>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Close search"
                  onClick={onClose}
                >
                  <X />
                </Button>
              </div>
              <CommandList
                className="max-h-[62dvh] px-1 py-1"
                aria-busy={searching}
              >
                {shortcutsGroup("Jump to", false)}
                {shortcutsGroup("Channels", true)}
                {error && (
                  <div
                    role="alert"
                    className="flex items-center justify-center gap-2 p-4"
                  >
                    Could not search messages.
                    <Button size="sm" variant="outline" onClick={onRetry}>
                      Retry
                    </Button>
                  </div>
                )}
                {isSearch && !error && !searching && items.length === 0 && (
                  <output className="text-muted-foreground block p-5 text-center text-sm">
                    No matching messages on these pages.
                  </output>
                )}
                {items.length > 0 && (
                  <CommandGroup heading="Messages">
                    {items.map((item) => (
                      <CommandItem
                        key={item.id}
                        value={item.id}
                        className="data-selected:border-foreground/25 mb-1.5 cursor-pointer items-start gap-3 rounded-xl! border px-3 py-2.5 last:mb-0 [&>svg]:hidden"
                        onSelect={() => {
                          onSelect({
                            id: item.id,
                            channel: item.channel,
                            target: item.target,
                          });
                        }}
                      >
                        <MessageHit
                          item={item}
                          query={text}
                          label={
                            channels.find((c) => c.path === item.channel)
                              ?.label ?? item.channel
                          }
                        />
                      </CommandItem>
                    ))}
                  </CommandGroup>
                )}
                {pagination && (
                  <Button
                    variant="ghost"
                    className="w-full"
                    disabled={pagination.disabled}
                    onClick={() => {
                      pagination.onLoadMore();
                    }}
                  >
                    {pagination.loading ? "Loading…" : "Search older threads"}
                  </Button>
                )}
              </CommandList>
            </>
          )}
        </SearchCommand>
      </DialogContent>
    </Dialog>
  );
};
