"use client";

import { toast } from "sonner";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useEffectEvent } from "react";
import { queryRoot, useBoardMembers } from "./use-board-view";
import type { InboxItemView } from "@vercel/board";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Bell } from "@/components/app-icons";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { readableMentions } from "../../lib/workspace/mentions";
import type { BoardClient } from "../../lib/board/client/transport";

const canHandle = (event: KeyboardEvent) =>
  !event.defaultPrevented &&
  !event.isComposing &&
  !event.repeat &&
  !event.metaKey &&
  !event.ctrlKey &&
  !event.altKey &&
  !(
    event.target instanceof Element &&
    event.target.closest("input,textarea,select,[contenteditable=true]")
  ) &&
  !document.querySelector("[role=dialog],[role=menu]");
interface Actions {
  id: string;
  board: BoardClient;
  refresh: () => void;
  snoozed: boolean;
}
const InboxActions = ({
  id,
  board,
  refresh,
  snoozed,
  close,
}: Actions & { close?: () => void }) => {
  const action = useMutation({
    mutationFn: async (kind: string) => {
      if (kind === "remove") {
        return await board.removeInbox(id);
      }
      if (kind === "keep") {
        return await board.markInbox(id, true);
      }
      return await board.snoozeInbox(
        id,
        kind === "wake"
          ? null
          : new Date(Date.now() + Number(kind) * 3_600_000).toISOString()
      );
    },
    onSuccess: () => {
      refresh();
      close?.();
    },
  });
  const key = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === "Delete" && !action.isPending) {
      event.preventDefault();
      action.mutate("remove");
    }
  });
  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (close && canHandle(e)) {
        key(e);
      }
    };
    window.addEventListener("keydown", handle);
    return () => {
      window.removeEventListener("keydown", handle);
    };
  }, [close]);
  return (
    <div className="flex flex-wrap items-center gap-1">
      {close && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            action.mutate("keep");
          }}
          disabled={action.isPending}
        >
          Keep unread
        </Button>
      )}
      <select
        aria-label="Inbox actions"
        value=""
        disabled={action.isPending}
        className="bg-background max-w-20 rounded-md border p-1 text-xs"
        onChange={(event) => {
          action.mutate(event.target.value);
        }}
      >
        <option disabled value="">
          More
        </option>
        {snoozed ? (
          <option value="wake">End snooze</option>
        ) : (
          <>
            <option value="1">Snooze 1 hour</option>
            <option value="24">Snooze 1 day</option>
            <option value="168">Snooze 1 week</option>
          </>
        )}
        <option value="remove">Remove from Inbox</option>
      </select>
      {action.error && <p role="alert">{action.error.message}</p>}
    </div>
  );
};
export const BoardInbox = ({
  board,
  items,
  displayChannel,
  onOpen,
  refresh,
}: {
  board: BoardClient;
  items: InboxItemView[];
  displayChannel: (path: string) => string;
  onOpen: (message: InboxItemView) => void;
  refresh: () => void;
}) => {
  const people = useBoardMembers(board);
  const mark = useMutation({
    mutationFn: async ({
      item,
      unread,
    }: {
      item: InboxItemView;
      unread: boolean;
    }) => await board.markInbox(item.message ?? item.thread, unread),
    onSuccess: refresh,
  });
  return (
    <div className="divide-y">
      {mark.error && (
        <p className="text-destructive p-3 text-sm" role="alert">
          {mark.error.message}
        </p>
      )}
      {items.map((item) => {
        const unread = item.unread > 0 || Boolean(item.unreadTask);
        return (
          <div
            className="flex items-center gap-2 p-3"
            key={item.message ?? item.thread}
          >
            <button
              type="button"
              className="hover:bg-accent min-w-0 flex-1 rounded-lg p-2 text-start"
              onClick={() => {
                if (unread) {
                  mark.mutate({ item, unread: false });
                }
                onOpen(item);
              }}
            >
              <span className="text-muted-foreground flex gap-2 text-xs">
                #{displayChannel(item.first.channel)}
                {item.snoozed !== null && (
                  <span>Until {new Date(item.snoozed).toLocaleString()}</span>
                )}
                {item.reasons.includes("mention") && <span> Mention </span>}
                {item.unreadTask && (
                  <span className="text-foreground font-medium">
                    {item.unreadTask === "assigned"
                      ? "Assigned to you"
                      : "Ready to start"}
                  </span>
                )}
                {item.unread > 0 && (
                  <span className="text-foreground font-medium">
                    {item.unread} unread
                  </span>
                )}
              </span>
              <span
                className={cn(
                  "mt-1 block truncate text-sm",
                  unread && "font-semibold"
                )}
              >
                {readableMentions(
                  item.first.text.split("\n")[0].replaceAll("**", ""),
                  people
                ) || "Attachment"}
              </span>
              {item.last.id !== item.first.id && (
                <span className="text-muted-foreground block truncate text-sm">
                  {readableMentions(item.last.text, people)}
                </span>
              )}
            </button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={mark.isPending}
              onClick={() => {
                mark.mutate({ item, unread: !unread });
              }}
            >
              {unread ? "Mark read" : "Mark unread"}
            </Button>
            <InboxActions
              id={item.message ?? item.thread}
              snoozed={item.snoozed !== null}
              board={board}
              refresh={refresh}
            />
          </div>
        );
      })}
    </div>
  );
};

export const Reader = ({
  next: onNext,
  close,
  ...props
}: Actions & { next: () => void; close: () => void }) => {
  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      if (canHandle(event) && event.key === "j") {
        event.preventDefault();
        onNext();
      }
    };
    window.addEventListener("keydown", handle);
    return () => {
      window.removeEventListener("keydown", handle);
    };
  }, [onNext]);
  return (
    <div className="flex flex-wrap items-center justify-between gap-1 border-b px-3 py-1">
      <InboxActions {...props} close={close} />
      <Button size="sm" variant="ghost" onClick={onNext} aria-keyshortcuts="j">
        Next unread · J
      </Button>
    </div>
  );
};
interface FollowProps {
  display?: "icon" | "menu";
  board: BoardClient;
  target: { channel: string } | { thread: string };
  refresh: () => void;
}

const useFollow = ({ board, target, refresh, display }: FollowProps) => {
  const query = useQuery({
    queryKey: [...queryRoot, "follows"],
    queryFn: async ({ signal }) => await board.follows(signal),
    staleTime: 15_000,
  });
  const active = query.data?.has(JSON.stringify(target)) ?? false;
  const toggle = useMutation({
    mutationFn: async () => await board.follow(target, !active),
    onSuccess: refresh,
    onError: (error) => {
      if (display === "menu") {
        toast.error(error.message);
      }
    },
  });
  const error = toggle.error ?? query.error;
  const disabled = toggle.isPending || query.isPending;
  const toggleFollow = () => {
    if (query.error) {
      void query.refetch();
    } else {
      toggle.mutate();
    }
  };
  return { active, disabled, error, toggleFollow };
};

export const Follow = (props: FollowProps) => {
  const { target, display = "icon" } = props;
  const { active, disabled, error, toggleFollow } = useFollow(props);
  const kind = "channel" in target ? "channel" : "thread";
  const help = active
    ? `Following this ${kind} in Inbox. Click to unfollow.`
    : `Follow this ${kind} to receive new messages in Inbox.`;
  const icon = (
    <Bell
      aria-hidden="true"
      className={active ? "fill-current" : "text-muted-foreground"}
    />
  );
  if (display === "menu") {
    const action = active ? "Unfollow in Inbox" : "Follow in Inbox";
    return (
      <DropdownMenuItem disabled={disabled} onClick={toggleFollow}>
        {icon}
        {error ? "Retry follows" : action}
      </DropdownMenuItem>
    );
  }
  const label = active ? "Following" : "Follow";
  return (
    <Button
      size={error ? "sm" : "icon-sm"}
      variant="ghost"
      aria-label={error ? "Retry follows" : label}
      aria-description={help}
      aria-pressed={active}
      disabled={disabled}
      title={error?.message ?? help}
      onClick={toggleFollow}
    >
      {error ? "Retry" : icon}
    </Button>
  );
};
