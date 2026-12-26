"use client";
import type { ReactNode } from "react";
import { searchReaders } from "../../lib/board/client/search";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ListFilter } from "@/components/app-icons";
import { channelLabel } from "../../lib/workspace/channel";
import type { WorkspaceChannel } from "../../lib/workspace/channel";
import type { BoardLocation, Navigate } from "../../lib/board/client/location";
import { inboxLists } from "../../lib/board/client/location";
import type { MessageView, ThreadSummaryView } from "@vercel/board";
import { useQuery } from "@tanstack/react-query";
import { queryRoot, useBoardMembers } from "./use-board-view";
import type { BoardClient } from "../../lib/board/client/transport";

export const selectStyle =
  "bg-background max-w-full min-w-0 truncate rounded-md border px-2 py-1.5 text-sm";
export const ViewFilters = ({
  location,
  navigate,
  channels,
  current,
  board,
  children,
}: {
  children?: ReactNode;
  location: BoardLocation;
  navigate: Navigate;
  channels: WorkspaceChannel[];
  current?: WorkspaceChannel;
  board: BoardClient;
}) => {
  const [expanded, setExpanded] = useState(false);
  const members = useBoardMembers(board);
  const { view } = location;
  const inbox = view === "inbox";
  const selected = location.show ?? "all";
  const change = (patch: Partial<BoardLocation>) => {
    navigate({
      ...location,
      ...patch,
      thread: undefined,
      message: undefined,
      item: undefined,
    });
  };
  const fields: ("channel" | "label" | "from" | "text")[] = [
    "from",
    "text",
    "label",
  ];
  if (view === "activity") {
    fields.unshift("channel");
  }
  const channelName = (path: string) =>
    board.capabilities.personal
      ? `#${channelLabel(path, channels.find((item) => item.path === path)?.details)}`
      : path;
  const selectedChannel =
    location.channel === undefined ? undefined : channelName(location.channel);
  const active = fields.filter((field) => location[field] !== undefined);
  const names = {
    channel: "Channel",
    label: "Label",
    text: "Text",
    from: "Author",
  };
  const tabs = inbox && (
    <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto">
      {inboxLists.map((value) => (
        <Button
          size="sm"
          className="capitalize"
          key={value}
          aria-pressed={selected === value}
          variant={selected === value ? "secondary" : "ghost"}
          onClick={() => {
            change({ show: value });
          }}
        >
          {value}
        </Button>
      ))}
    </div>
  );
  return (
    <div className="@container shrink-0 border-b px-3 py-2">
      <div className="flex items-center gap-2">
        {tabs}
        {tabs === false && (
          <span className="text-muted-foreground min-w-0 flex-1 truncate text-xs">
            {view === "activity"
              ? `Latest activity in ${selectedChannel ?? "all workspace channels"}`
              : selectedChannel}
            {view === "channel" &&
              current?.threads !== undefined &&
              current.messages !== undefined && (
                <>
                  {" "}
                  · {current.threads}{" "}
                  {current.threads === 1 ? "thread" : "threads"} ·{" "}
                  {current.messages}{" "}
                  {current.messages === 1 ? "message" : "messages"}
                </>
              )}
          </span>
        )}
        {children}
        {!inbox && (
          <Button
            size="sm"
            variant={expanded ? "secondary" : "ghost"}
            aria-expanded={expanded}
            onClick={() => {
              setExpanded(!expanded);
            }}
          >
            <ListFilter />
            Filter
          </Button>
        )}
      </div>
      {!inbox && active.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-1">
          {active.map((field) => (
            <Button
              key={field}
              size="sm"
              variant="outline"
              className="max-w-full"
              onClick={() => {
                change({ [field]: undefined });
              }}
            >
              <span className="truncate">
                {names[field]} ·{" "}
                {field === "channel"
                  ? selectedChannel
                  : (members.find((member) => member.actor === location[field])
                      ?.name ?? location[field])}
              </span>{" "}
              ×
            </Button>
          ))}
        </div>
      )}
      {expanded && (
        <form
          key={JSON.stringify(fields.map((field) => location[field]))}
          className="mt-2 flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const read = (field: string) => {
              const value = form.get(field);
              if (typeof value !== "string" || !value.trim()) {
                return "";
              }
              return value.trim();
            };
            change(
              Object.fromEntries(
                fields.map((field) => [field, read(field) || undefined])
              )
            );
            setExpanded(false);
          }}
        >
          {fields.map((field) => (
            <label key={field} className="grid min-w-28 flex-1 gap-1 text-xs">
              {names[field]}
              {field === "label" || field === "text" ? (
                <Input
                  name={field}
                  maxLength={200}
                  placeholder={
                    field === "label" ? "key=value" : "Find in threads"
                  }
                  defaultValue={location[field]}
                />
              ) : (
                <select
                  name={field}
                  className={selectStyle}
                  defaultValue={location[field] ?? ""}
                >
                  <option value="">Any</option>
                  {field === "channel"
                    ? channels.map(({ path }) => (
                        <option key={path} value={path}>
                          {channelName(path)}
                        </option>
                      ))
                    : members.map((member) => (
                        <option key={member.actor} value={member.actor}>
                          {member.name} · @{member.handle}
                        </option>
                      ))}
                </select>
              )}
            </label>
          ))}
          <Button type="submit" size="sm">
            Apply
          </Button>
        </form>
      )}
    </div>
  );
};

export const ReplyMatch = ({
  board,
  summary,
  location,
  onOpen,
}: {
  board: BoardClient;
  location: BoardLocation;
  onOpen: (message: MessageView) => void;
  summary: ThreadSummaryView;
}) => {
  const members = useBoardMembers(board);
  const { text, label, from } = location;
  const match = useQuery({
    queryKey: [
      ...queryRoot,
      "match",
      summary.message.id,
      { text, label, from, members },
    ],
    queryFn: async ({ signal }) =>
      await searchReaders(board, members).findReply(
        summary,
        { text, label, from },
        signal
      ),
  });
  const reply = match.data;
  if (
    !reply ||
    (location.view === "activity" && summary.last?.id === reply.id)
  ) {
    return null;
  }
  return (
    <button
      type="button"
      className="hover:bg-accent text-muted-foreground block w-full truncate rounded-md px-3 py-2 text-left text-sm"
      onClick={() => {
        onOpen(reply);
      }}
    >
      Matching reply · {reply.text}
    </button>
  );
};
