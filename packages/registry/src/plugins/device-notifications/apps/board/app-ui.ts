"use client";

import { useEffect } from "react";
import type { ComponentProps } from "react";
import { definePlugin, slot } from "@/chatjs/core/ui/slots";
import {
  BoardLiveEvents,
  BoardNotificationControls,
} from "@/integrations/board/slots";
import { DeviceNotifications } from "./device-notifications";
import { notifyBoardEvent } from "./notifications";

const Alerts = ({
  subscribe,
  userId,
  workspaceId,
  actor,
  loadThread,
  messageHref,
}: ComponentProps<typeof BoardLiveEvents>) => {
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

export default definePlugin({
  id: "device-notifications",
  slots: [
    slot(BoardLiveEvents, Alerts),
    slot(BoardNotificationControls, DeviceNotifications),
  ],
});
