"use client";
import { useMutation } from "@tanstack/react-query";
import type { ComponentProps } from "react";
import type { AgentReplyActions } from "@/integrations/board/slots";
import { FollowUpSuggestionsView } from "@/chatjs/plugins/followup-suggestions/followup-suggestions-view";
import { useState } from "react";
import { Sparkles } from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { z } from "zod";

const Suggestions = ({
  root,
  reply,
  preview,
  onSuggest,
}: ComponentProps<typeof AgentReplyActions>) => {
  const [open, setOpen] = useState(false);
  const { data, mutate, isIdle, isError } = useMutation({
    retry: false,
    mutationFn: async () => {
      if (preview === true) {
        return [
          "What should I check next?",
          "Can you give an example?",
          "Who should review this?",
        ];
      }
      const response = await fetch(
        `/api/board-ai/suggestions/${root.id}/${reply.id}`,
        { method: "POST" }
      );
      if (!response.ok) {
        throw new Error("Could not generate suggestions");
      }
      return z.array(z.string()).parse(await response.json());
    },
  });
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next && isIdle) {
          mutate();
        }
      }}
    >
      <PopoverTrigger
        aria-label="Suggest replies"
        title="Suggest replies"
        className="text-muted-foreground hover:bg-accent hover:text-accent-foreground inline-flex size-7 items-center justify-center rounded-md"
      >
        <Sparkles className="size-4" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent
        aria-label="Suggested replies"
        side="top"
        className="max-h-[min(22rem,60dvh)] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl p-2"
      >
        {data && data.length > 0 ? (
          <FollowUpSuggestionsView
            stacked
            className="my-0 w-full"
            suggestions={data}
            onSelect={(text) => {
              onSuggest(text);
              setOpen(false);
            }}
          />
        ) : (
          <output className="text-muted-foreground px-2 py-1 text-xs">
            {isError || data ? "Suggestions unavailable" : "Suggesting…"}
          </output>
        )}
      </PopoverContent>
    </Popover>
  );
};
export const BoardSuggestions = (
  props: ComponentProps<typeof AgentReplyActions>
) => (
  <Suggestions
    key={`${props.root.id}:${props.root.revision}:${props.reply.id}:${props.reply.revision}`}
    {...props}
  />
);
