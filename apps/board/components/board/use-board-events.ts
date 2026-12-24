"use client";
import { workspaceUrl } from "../../lib/workspace/url";

import { useEffect, useState } from "react";
import type { ComponentProps } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { BoardLiveEvents } from "@/integrations/board/slots";
import { boardApi } from "./client";
import { boardHref } from "./location";
import { boardRefresh } from "./refresh";
import { queryRoot } from "./use-board-view";

type LiveEvents = ComponentProps<typeof BoardLiveEvents>;
export const messageHref: LiveEvents["messageHref"] = ({ channel, re, id }) =>
  boardHref({
    view: "channel",
    channel,
    thread: re ?? id,
    message: re === null ? undefined : id,
  });

interface Connection {
  connected?: boolean;
  subscribe?: LiveEvents["subscribe"];
}

export const useBoardEvents = (installed: boolean) => {
  const cache = useQueryClient();
  const [live, setLive] = useState<Connection>({});
  useEffect(() => {
    if (!installed) {
      return () => {
        /* Fixture writes already refresh the Board. */
      };
    }
    const events = new EventSource(workspaceUrl(`${boardApi}/events`));
    const controller = new AbortController();
    const refreshOnEvent = boardRefresh(controller.signal, async () => {
      await cache.invalidateQueries({ queryKey: queryRoot });
    });
    const subscribe: LiveEvents["subscribe"] = (receive, signal) => {
      events.addEventListener(
        "board",
        (event: MessageEvent<string>) => {
          receive(event.data);
        },
        { signal }
      );
    };
    // Keep the same subscription through reconnects and replay.
    events.addEventListener("board", () => {
      refreshOnEvent();
    });
    events.addEventListener("open", () => {
      setLive({ connected: true, subscribe });
      refreshOnEvent();
    });
    events.addEventListener("error", () => {
      setLive({ connected: false, subscribe });
    });
    return () => {
      controller.abort();
      events.close();
    };
  }, [cache, installed]);
  return live;
};
