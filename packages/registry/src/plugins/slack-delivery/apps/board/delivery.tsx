"use client";

import { workspaceUrl } from "@/lib/workspace/url";
import { useQuery } from "@tanstack/react-query";
import type { ComponentProps } from "react";
import { z } from "zod";
import type { BoardDeliveryControls } from "@/integrations/board/slots";
import { Button } from "@/components/ui/button";

type Delivery = ComponentProps<typeof BoardDeliveryControls>;
export const SlackDelivery = ({
  request,
  channel,
  thread,
  disabled,
  boardOnly,
  onBoardOnlyChange,
}: Delivery) => {
  const { data = [], isError } = useQuery({
    queryKey: ["slack-delivery", channel, thread],
    queryFn: async ({ signal }) => {
      const url = new URL(
        workspaceUrl("/api/workspace/slack-delivery"),
        window.location.origin
      );
      url.searchParams.set("channel", channel);
      if (thread !== undefined) {
        url.searchParams.set("thread", thread);
      }
      const result = await request(new Request(url, { signal }));
      // Board can run without the optional mirror route.
      if (result.status === 404) {
        return [];
      }
      if (!result.ok) {
        throw new Error("Cannot check Slack delivery.");
      }
      return z.array(z.string()).parse(await result.json());
    },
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
