"use client";

import { useQuery } from "@tanstack/react-query";
import type { ComponentProps } from "react";
import { z } from "zod";
import { definePlugin, slot } from "@/chatjs/core/ui/slots";
import { BoardDeliveryControls } from "@/integrations/board/slots";
import { Button } from "@/components/ui/button";

type Delivery = ComponentProps<typeof BoardDeliveryControls>;
type Lookup = (
  draft: Pick<Delivery, "channel" | "thread">,
  signal: AbortSignal
) => Promise<string[]>;

export const slackDelivery = (lookup: Lookup) => {
  const SlackDelivery = ({
    channel,
    thread,
    disabled,
    boardOnly,
    onBoardOnlyChange,
  }: Delivery) => {
    const { data = [], isError } = useQuery({
      queryKey: ["slack-delivery", channel, thread],
      queryFn: async ({ signal }) => await lookup({ channel, thread }, signal),
      staleTime: 30_000,
    });
    if (!isError && !data.length) {
      return null;
    }
    const destinations = data.join(", ");
    const label = isError ? "Slack sync unknown" : `Syncing to ${destinations}`;
    const help = isError
      ? "Could not check Slack destinations."
      : `Slack: ${destinations}.`;
    return (
      <Button
        type="button"
        size="sm"
        variant={boardOnly ? "secondary" : "ghost"}
        disabled={disabled}
        className="max-w-40 min-w-0 px-2 text-xs"
        aria-pressed={boardOnly}
        title={
          boardOnly
            ? `${help} Click to restore sync.`
            : `${help} Click to keep this message on Board only.`
        }
        onClick={() => {
          onBoardOnlyChange(!boardOnly);
        }}
      >
        <span className="truncate">{boardOnly ? "Board only" : label}</span>
      </Button>
    );
  };
  return definePlugin({
    id: "slack-delivery",
    slots: [slot(BoardDeliveryControls, SlackDelivery)],
  });
};

export const appUi = slackDelivery(async ({ channel, thread }, signal) => {
  const params = new URLSearchParams({ channel });
  if (thread !== undefined) {
    params.set("thread", thread);
  }
  const result = await fetch(`/api/workspace/slack-delivery?${params}`, {
    signal,
  });
  if (!result.ok) {
    throw new Error("Cannot check Slack delivery.");
  }
  return z.array(z.string()).parse(await result.json());
});
