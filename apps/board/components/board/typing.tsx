"use client";

import { useEffect, useState } from "react";
import { UnsupportedReadError } from "../../lib/board/client/transport";
import type { BoardClient } from "../../lib/board/client/transport";
import { useBoardMembers } from "./use-board-view";

export const ThreadTyping = ({
  board,
  channel,
  thread,
  actor,
}: {
  board: BoardClient;
  channel: string;
  thread: string;
  actor: string;
}) => {
  const members = useBoardMembers(board);
  const [actors, setActors] = useState<string[]>([]);
  useEffect(() => {
    let controller: AbortController | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const listen = async (
      signal: AbortSignal,
      cursor?: string
    ): Promise<void> => {
      try {
        const page = await board.listTyping(channel, signal, cursor);
        if (signal.aborted) {
          return;
        }
        setActors(
          page.typing
            .filter(
              (entry) => entry.thread === thread && entry.actor.id !== actor
            )
            .map((entry) => entry.actor.id)
        );
        // Each SDK response replaces the list. The next read waits for a change or lease expiry.
        void listen(signal, page.cursor);
      } catch (error) {
        if (!signal.aborted) {
          setActors([]);
          if (!(error instanceof UnsupportedReadError)) {
            retry = setTimeout(() => {
              void listen(signal);
            }, 10_000);
          }
        }
      }
    };
    const stop = () => {
      controller?.abort();
      clearTimeout(retry);
    };
    const update = () => {
      stop();
      if (document.hidden) {
        setActors([]);
      } else {
        controller = new AbortController();
        void listen(controller.signal);
      }
    };
    update();
    document.addEventListener("visibilitychange", update);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", update);
    };
  }, [board, channel, thread, actor]);
  const names = members
    .filter((member) => actors.includes(member.actor))
    .map((member) => member.name);
  if (names.length === 0) {
    return null;
  }
  const who = names.length > 2 ? "Several people" : names.join(" and ");
  return (
    <output className="text-muted-foreground block truncate px-4 pt-2 text-xs">
      {who} {names.length === 1 ? "is" : "are"} typing…
    </output>
  );
};
