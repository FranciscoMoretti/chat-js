"use client";

import { definePlugin, slot } from "@/chatjs/core/ui/slots";
import { BoardDeliveryControls } from "@/integrations/board/slots";
import { SlackDelivery } from "./delivery";

export default definePlugin({
  id: "slack-delivery",
  slots: [slot(BoardDeliveryControls, SlackDelivery)],
});
