"use client";

import type { ComponentProps } from "react";
import type { BoardMessageActions } from "@/integrations/board/slots";
import { SmilePlus } from "@/components/app-icons";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";

const reactionGlyphs: Readonly<Record<string, string>> = {
  "+1": "👍",
  thumbs_up: "👍",
  thumbsup: "👍",
  heart: "❤️",
  eyes: "👀",
  tada: "🎉",
};

export const Reactions = ({
  message,
  actor,
  canReact,
  onReact,
  pending,
}: ComponentProps<typeof BoardMessageActions>) => {
  const aliases = new Set(["thumbs_up", "thumbsup", "+1"]);
  const raw = Object.entries(message.reactions);
  const thumbs = raw.filter(([key]) => aliases.has(key));
  const reactions = raw.filter(([key]) => !aliases.has(key));
  if (thumbs.length) {
    reactions.push([
      "thumbs_up",
      [...new Set(thumbs.flatMap(([, people]) => people))],
    ]);
  }
  const toggle = (emoji: string) => {
    const match =
      emoji === "thumbs_up"
        ? (thumbs.find(
            ([, people]) => actor !== undefined && people.includes(actor)
          ) ?? thumbs[0])
        : raw.find(([key]) => key === emoji);
    onReact(
      match?.[0] ?? emoji,
      actor !== undefined && Boolean(match?.[1].includes(actor))
    );
  };
  return (
    <>
      {reactions.map(([emoji, actors]) => {
        const selected = actor !== undefined && actors.includes(actor);
        return (
          <Button
            key={emoji}
            size="sm"
            variant="outline"
            aria-label={`React with ${emoji}`}
            aria-pressed={selected}
            disabled={!canReact || pending}
            onClick={() => {
              toggle(emoji);
            }}
          >
            {reactionGlyphs[emoji] ?? emoji} {actors.length}
          </Button>
        );
      })}
      {canReact && (
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label="Add reaction"
            disabled={pending}
            className="hover:bg-muted rounded-md p-2"
          >
            <SmilePlus className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            {["thumbs_up", "heart", "eyes", "tada"].map((key) => (
              <DropdownMenuItem
                key={key}
                onClick={() => {
                  toggle(key);
                }}
              >
                {reactionGlyphs[key]} {key.replace("_", " ")}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </>
  );
};
