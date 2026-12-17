"use client";

import { useQuery, useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import type { FactoryBoardClient } from "./board-client";
import { queryRoot } from "./use-board-view";

interface ScheduleProps {
  board: FactoryBoardClient;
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
  const me = useQuery({
    queryKey: [...queryRoot, "me"],
    queryFn: async ({ signal }) => await board.me(signal),
  });
  const actor = me.data?.actor;
  const pending = useQuery({
    queryKey: [...queryRoot, "schedules", channel, actor],
    enabled: actor !== undefined,
    queryFn: async ({ signal }) =>
      await board.schedules(channel, actor ?? "", signal),
    refetchInterval: 15_000,
  });
  const schedules =
    pending.data?.filter((item) => item.re === (thread ?? null)) ?? [];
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
            <p className="truncate">{item.text || item.attachments[0]?.name}</p>
            <p className="text-muted-foreground">
              {item.next?.slice(0, 16).replace("T", " ")} UTC
            </p>
          </div>
          <Button
            aria-label={`Cancel scheduled message ${item.text}`}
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
