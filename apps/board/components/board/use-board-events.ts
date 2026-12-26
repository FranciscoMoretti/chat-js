"use client";
import { workspaceUrl } from "../../lib/workspace/url";

import { useEffect, useState } from "react";
import type { ComponentProps } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { BoardLiveEvents } from "@/integrations/board/slots";
import { boardApi } from "../../lib/board/client/transport";
import { boardHref } from "../../lib/board/client/location";
import { boardRefresh, shouldRefresh } from "../../lib/board/client/refresh";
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
    const inbox = new EventSource(workspaceUrl(`${boardApi}/me/inbox/events`));
    const controller = new AbortController();
    // The SDK resumes with Last-Event-ID. Re-read the selected page and the
    // server's global count together, including on reconnect or a missed wake.
    const refreshInbox = boardRefresh(controller.signal, async () => {
      await cache.invalidateQueries({ queryKey: [...queryRoot, "inbox"] });
    });
    const inboxChanged = () => {
      refreshInbox();
    };
    inbox.addEventListener("open", inboxChanged);
    inbox.addEventListener("inbox", inboxChanged);
    inbox.addEventListener("error", inboxChanged);
    const refreshOnEvent = boardRefresh(
      controller.signal,
      async (views) => {
        await cache.invalidateQueries({
          queryKey: queryRoot,
          predicate: (query) =>
            shouldRefresh(views, query.queryKey) &&
            (query.queryKey[1] !== "inbox" ||
              views.has("inbox-content") ||
              inbox.readyState !== EventSource.OPEN),
        });
      },
      cache
    );
    // Membership changes live outside the SDK. Check access independently
    // without polling the entire message history while the feed is healthy.
    let interval = 0;
    let timer: ReturnType<typeof setInterval> | undefined;
    const reconcile = (ms: number) => {
      if (interval === ms) {
        return;
      }
      interval = ms;
      clearInterval(timer);
      timer = setInterval(() => {
        if (document.hidden) {
          return;
        }
        if (events.readyState !== EventSource.OPEN) {
          refreshOnEvent();
          return;
        }
        void cache.invalidateQueries({
          queryKey: queryRoot,
          predicate: ({ queryKey: [, view] }) =>
            view === "me" || view === "members" || view === "channels",
        });
        if (inbox.readyState !== EventSource.OPEN) {
          refreshInbox();
        }
      }, ms);
    };
    reconcile(15_000);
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
    events.addEventListener("board", (event: MessageEvent<string>) => {
      refreshOnEvent(event.data);
    });
    events.addEventListener("open", () => {
      reconcile(90_000);
      setLive({ connected: true, subscribe });
      refreshOnEvent();
    });
    events.addEventListener("error", () => {
      reconcile(15_000);
      setLive({ connected: false, subscribe });
    });
    return () => {
      clearInterval(timer);
      controller.abort();
      inbox.close();
      events.close();
    };
  }, [cache, installed]);
  return live;
};
