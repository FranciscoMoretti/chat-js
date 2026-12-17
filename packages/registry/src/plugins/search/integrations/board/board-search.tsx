"use client";
import { useState } from "react";
import type { ComponentProps } from "react";
import type { ThreadSearch } from "@/components/board-slots";
import type { SearchRequest } from "@/chatjs/ui/search/use-search";
import { Search } from "@/chatjs/ui/search/search";
import { LoaderCircle, MessageSquare, X } from "@/components/app-icons";

const icons = { spinner: LoaderCircle, result: MessageSquare, close: X };

export const BoardSearch = ({
  channels,
  selected,
  queryRoot,
  loadThreads,
  onClose,
  onSelect,
}: ComponentProps<typeof ThreadSearch>) => {
  const [chosenChannel, setChosenChannel] = useState<string>();
  const channel = chosenChannel ?? selected ?? channels[0]?.path ?? "";
  return (
    <Search
      title="Search Board"
      scope={[...queryRoot, "threads", channel]}
      enabled={Boolean(channel)}
      filters={
        <label className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">Channel</span>
          <select
            value={channel}
            onChange={(event) => {
              setChosenChannel(event.target.value);
            }}
            className="bg-background max-w-52 min-w-0 truncate rounded-md border px-2 py-1"
          >
            {channels.map(({ path, label }) => (
              <option value={path} key={path}>
                #{label}
              </option>
            ))}
          </select>
        </label>
      }
      search={async ({ query, cursor, signal }: SearchRequest<string>) => {
        const page = await loadThreads(
          { channel, text: query, before: cursor },
          signal
        );
        return {
          items: page.threads.map(({ message }) => ({
            id: message.id,
            channel: message.channel,
            title: message.text.split("\n")[0].replaceAll("**", ""),
          })),
          nextCursor: page.older,
        };
      }}
      inputLabel="Search Board messages"
      emptyMessage="No matching messages on these pages."
      idleMessage="Search messages in the selected channel."
      moreLabel="Search older threads"
      surface="threads"
      icons={icons}
      onClose={onClose}
      onSelect={onSelect}
    />
  );
};
