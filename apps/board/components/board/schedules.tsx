"use client";

import { useQuery, useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import type { BoardClient } from "../../lib/board/client/transport";
import { readableMentions } from "../../lib/workspace/mentions";
import {
  queryRoot,
  useBoardMembers,
  usePersonalSchedules,
} from "./use-board-view";

interface ScheduleProps {
  board: BoardClient;
  channel: string;
  thread?: string;
  onChanged: () => void;
}

export const BoardSchedules = ({
  board,
  channel,
  thread,
  onChanged,
}: ScheduleProps) => {
  const members = useBoardMembers(board);
  const me = useQuery({
    queryKey: [...queryRoot, "me"],
    queryFn: async ({ signal }) => await board.me(signal),
  });
  const pending = usePersonalSchedules(board, me.data?.actor);
  const schedules =
    pending.data?.filter(
      (item) => item.channel === channel && item.re === (thread ?? null)
    ) ?? [];
  const cancel = useMutation({
    mutationFn: async (id: string) => await board.cancelSchedule(id),
    onSuccess: onChanged,
  });
  if (schedules.length === 0) {
    return null;
  }
  return (
    <details className="bg-muted/45 mb-2 max-h-36 overflow-y-auto rounded-lg px-3 py-2 text-xs">
      <summary className="cursor-pointer font-medium">
        Scheduled messages ({schedules.length})
      </summary>
      {schedules.map((item) => (
        <div key={item.id} className="mt-2 flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <p className="truncate">
              {readableMentions(item.text, members) ||
                item.attachments[0]?.name}
            </p>
            <p className="text-muted-foreground">
              {item.next?.slice(0, 16).replace("T", " ")} UTC
            </p>
          </div>
          <Button
            aria-label={`Cancel scheduled message ${readableMentions(item.text, members)}`}
            size="sm"
            variant="outline"
            disabled={cancel.isPending}
            onClick={() => {
              cancel.mutate(item.id);
            }}
          >
            Cancel
          </Button>
        </div>
      ))}
      {cancel.error && <p role="alert">{cancel.error.message}</p>}
    </details>
  );
};

export const ScheduleList = ({
  board,
  actor,
  all,
  open,
  onChanged,
  toggle,
}: {
  board: BoardClient;
  actor: string;
  all: boolean;
  open: (channel: string, thread?: string) => void;
  onChanged: () => void;
  toggle: () => void;
}) => {
  const members = useBoardMembers(board);
  const items = usePersonalSchedules(board, actor, all);
  const cancel = useMutation({
    mutationFn: async (id: string) => await board.cancelSchedule(id),
    onSuccess: onChanged,
  });
  return (
    <div className="divide-y px-2 text-sm">
      <div className="flex items-center justify-between py-2">
        Your scheduled messages{" "}
        <Button size="sm" variant="outline" onClick={toggle}>
          {all ? "Pending only" : "Show history"}
        </Button>
      </div>
      {items.data?.length === 0 && (
        <p className="text-muted-foreground py-4">No scheduled messages.</p>
      )}
      {items.isPending && <p>Loading schedules…</p>}
      {(items.error ?? cancel.error) && (
        <p role="alert">{items.error?.message ?? cancel.error?.message}</p>
      )}
      {items.data?.map((item) => (
        <div key={item.id} className="flex items-center gap-2 py-3">
          <button
            type="button"
            className="min-w-0 flex-1 text-start"
            onClick={() => {
              open(item.channel, item.re ?? undefined);
            }}
          >
            <span className="block truncate font-medium">
              {readableMentions(item.text, members) ||
                item.attachments[0]?.name}
            </span>
            <span className="text-muted-foreground text-xs">
              #{item.channel} · {item.state}{" "}
              {item.next !== null && new Date(item.next).toLocaleString()}
            </span>
          </button>
          {item.state === "pending" && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                cancel.mutate(item.id);
              }}
              disabled={cancel.isPending}
            >
              Cancel
            </Button>
          )}
        </div>
      ))}
    </div>
  );
};
