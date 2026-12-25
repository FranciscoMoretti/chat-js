"use client";

import { useEffect } from "react";
import type { ComponentProps } from "react";
import type { BoardLiveEvents as EventsSlot } from "@/integrations/board/slots";
import { notifyBoardEvent } from "./notifications";

export { DeviceNotifications as BoardNotificationControls } from "./device-notifications";

export const BoardLiveEvents = ({
  subscribe,
  userId,
  workspaceId,
  actor,
  loadThread,
  messageHref,
}: ComponentProps<typeof EventsSlot>) => {
  useEffect(() => {
    const controller = new AbortController();
    subscribe((data) => {
      void notifyBoardEvent(
        data,
        { userId, workspaceId, actor, loadThread, messageHref },
        controller.signal
      );
    }, controller.signal);
    return () => {
      controller.abort();
    };
  }, [subscribe, userId, workspaceId, actor, loadThread, messageHref]);
  return null;
};
